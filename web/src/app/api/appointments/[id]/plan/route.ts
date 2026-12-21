import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { notifyPatient } from '@/lib/notify-patient'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'

/**
 * POST /api/appointments/[id]/plan
 *   { presentingComplaints, diagnosis, treatmentPlan,
 *     investigations?, pastHistory?, currentMedications? }
 *
 * The one place a doctor records structured clinical documentation against an
 * appointment, for EVERY visit type -- in-person, virtual and home visit.
 *
 * This used to refuse anything but a virtual consultation, which pushed a
 * doctor finishing a physical visit back to the free-text doctor_notes field.
 * The restriction was in this route only; the columns were always there.
 *
 * Which fields are offered differs by visit type (the form decides: a home
 * visit and a virtual consult ask for history and current medications, since
 * the doctor has no clinic file in front of them). What is REQUIRED does not:
 * complaints, diagnosis and plan, on every visit type. Everything else is
 * optional, and "none" is a legitimate answer to any of them -- hence the
 * emptiness check below is on the string being blank, not on clinical content.
 *
 * Uses getServerUser (not requireRole) and the exact dual-path doctor-identity
 * check from POST /api/virtual/end -- a direct booking's doctor has no
 * hospital role for requireRole to resolve, so "is this caller the treating
 * doctor" has to be checked against the appointment row itself, the same way
 * ending the call already does.
 *
 * Called cross-origin by the doctors app -- needs real CORS handling.
 */
export async function OPTIONS() {
  return corsOptions()
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const res = await handlePOST(req, ctx)
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

interface PlanBody {
  presentingComplaints?: string | null
  diagnosis?: string | null
  investigations?: string | null
  treatmentPlan?: string | null
  pastHistory?: string | null
  currentMedications?: string | null
}

/** The three a consultation is not a record without. */
const REQUIRED: { key: keyof PlanBody; label: string }[] = [
  { key: 'presentingComplaints', label: 'Presenting complaints' },
  { key: 'diagnosis', label: 'Diagnosis' },
  { key: 'treatmentPlan', label: 'Plan' },
]

async function handlePOST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const { id } = await params
  const db = createAdminClient()

  const { data: appt } = await db
    .from('appointments')
    .select('id, type, doctor_id, doctor_user_id')
    .eq('id', id)
    .single()
  if (!appt) return Errors.notFound('Appointment')

  // Verify caller is the treating doctor. Direct (hospital-less) bookings have
  // no `doctors` row -- doctor_user_id points straight at users.id instead.
  let callerIsDoctor = false
  if (appt.doctor_user_id) {
    const { data: docUser } = await db.from('users').select('auth_id').eq('id', appt.doctor_user_id).single()
    callerIsDoctor = docUser?.auth_id === user.id
  } else {
    const { data: doctor } = await db
      .from('doctors')
      .select('id, auth_user_id, user_id')
      .eq('id', appt.doctor_id ?? '')
      .maybeSingle() as { data: { id: string; auth_user_id: string | null; user_id: string | null } | null }

    callerIsDoctor = doctor?.auth_user_id === user.id
    if (!callerIsDoctor && doctor?.user_id) {
      const { data: docUser } = await db.from('users').select('auth_id').eq('id', doctor.user_id).single()
      callerIsDoctor = docUser?.auth_id === user.id
    }
  }
  if (!callerIsDoctor) return Errors.forbidden('Only the treating doctor can share a consultation plan')

  const body = (await req.json().catch(() => null)) as PlanBody | null
  if (!body) return Errors.validation('Request body is required')

  const missing = REQUIRED.filter(f => !(body[f.key] ?? '').toString().trim()).map(f => f.label)
  if (missing.length) {
    return Errors.validation(
      `${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} required. Enter "none" if there is nothing to record.`,
    )
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  const text = (v: string | null | undefined) => v?.trim() || null
  if ('presentingComplaints' in body) update.presenting_complaints = text(body.presentingComplaints)
  if ('diagnosis' in body) update.diagnosis = text(body.diagnosis)
  if ('investigations' in body) update.investigations = text(body.investigations)
  if ('treatmentPlan' in body) update.treatment_plan = text(body.treatmentPlan)
  if ('pastHistory' in body) update.past_history = text(body.pastHistory)
  if ('currentMedications' in body) update.current_medications = text(body.currentMedications)

  const { error } = await db.from('appointments').update(update as never).eq('id', id)
  if (error) return Errors.internal(error.message)

  await notifyPatient(
    db, id, 'consultation_plan', 'Consultation Summary Ready',
    'Your doctor has shared your consultation summary.',
  )

  return NextResponse.json({ success: true })
}
