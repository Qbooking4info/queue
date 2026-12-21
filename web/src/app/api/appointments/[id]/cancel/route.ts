import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { NextRequest, NextResponse } from 'next/server'
import { Errors } from '@/lib/api-error'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { decideRefund, executeRefund, REFUND_WINDOW_HOURS, hoursUntil } from '@/lib/refunds'

export async function OPTIONS() {
  return corsOptions()
}

/**
 * POST /api/appointments/[id]/cancel   { reason? }
 *
 * A patient cancelling their own booking, and the refund decision that goes
 * with it.
 *
 * This exists because the decision involves money. Cancelling used to be a
 * direct client write: the app computed the refund percentage from the clock on
 * the phone and wrote it into the row itself. Under the old rules that was
 * merely untidy -- nothing read refund_pct, and no money ever moved. Now that
 * payment is taken before a booking exists and a refund reverses a real charge,
 * a number the client chose is a number the client can choose differently. The
 * window is measured here, against the server's clock, from the appointment's
 * own date and time.
 *
 * The policy itself lives in lib/refunds.ts and is deliberately narrow: a full
 * refund with at least 24 hours' notice, nothing inside that. The slot was held
 * and the hospital can no longer refill it.
 *
 * GET on the same path answers "what would happen if I cancelled now?" without
 * cancelling, so the app can tell the patient what they are about to lose
 * before they confirm rather than after.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withCors(await handle(req, ctx, 'preview'))
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withCors(await handle(req, ctx, 'cancel'))
}

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

/** Statuses a patient may still walk away from. */
const CANCELLABLE = ['pending', 'confirmed']

async function handle(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  mode: 'preview' | 'cancel',
) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()
  const { id } = await params

  const db = createAdminClient()
  const { data: profile } = await db.from('users').select('id').eq('auth_id', user.id).single()
  if (!profile) return Errors.notFound('User profile')
  const callerId = (profile as { id: string }).id

  const { data: appt } = await db
    .from('appointments')
    .select('id, patient_id, status, approval_status, appointment_date, start_time, booking_ref')
    .eq('id', id)
    .single()
  if (!appt) return Errors.notFound('Appointment')
  const a = appt as unknown as {
    patient_id: string | null; status: string; approval_status: string | null
    appointment_date: string; start_time: string | null; booking_ref: string | null
  }

  // A linked dependent's booking carries the DEPENDENT'S own id as patient_id
  // (20260827000001), so the caretaker who paid for it is not patient_id and
  // needs the explicit link check -- the same rule payments/initialize applies
  // to deciding who may pay. Whoever may pay for a booking may cancel it.
  if (a.patient_id !== callerId) {
    // No patient_id at all is a walk-in the desk created, which no patient
    // account owns and none may cancel from the app.
    if (!a.patient_id) return Errors.forbidden('This booking belongs to another patient')
    const { data: link } = await db
      .from('dependent_links')
      .select('id')
      .eq('caretaker_id', callerId)
      .eq('dependent_id', a.patient_id)
      .eq('status', 'active')
      .maybeSingle()
    if (!link) return Errors.forbidden('This booking belongs to another patient')
  }

  const notice = hoursUntil(a.appointment_date, a.start_time)
  // An unapproved booking is case 1 of the policy whoever ends it: the patient
  // is owed their money back because they never got a decision, and walking
  // away while still waiting for one is not the same as changing their mind
  // about a booking the hospital accepted.
  const trigger = a.approval_status === 'pending_approval' || a.approval_status === 'rejected'
    ? 'not_approved' as const
    : 'patient_cancelled' as const

  if (mode === 'preview') {
    const decision = decideRefund({
      trigger,
      appointmentDate: a.appointment_date,
      startTime: a.start_time,
    })
    return NextResponse.json({
      cancellable: CANCELLABLE.includes(a.status),
      status: a.status,
      refundPct: decision.pct,
      reason: decision.reason,
      hoursNotice: Math.floor(notice),
      windowHours: REFUND_WINDOW_HOURS,
    })
  }

  const body = await req.json().catch(() => ({})) as { reason?: string }
  const now = new Date().toISOString()

  // Guarded on status, so a booking already cancelled, checked in or seen
  // cannot be cancelled a second time -- which would otherwise refund it a
  // second time. The guard, not the read above, is what makes this safe under
  // two taps arriving together.
  const { data: updated } = await db
    .from('appointments')
    .update({
      status: 'cancelled',
      cancellation_reason: body.reason?.trim() || 'Cancelled by the patient',
      cancelled_at: now,
      updated_at: now,
    } as never)
    .eq('id', id)
    .in('status', CANCELLABLE)
    .select('id')

  if (!updated?.length) {
    return Errors.validation(
      a.status === 'cancelled'
        ? 'This booking is already cancelled'
        : `A booking that is ${a.status.replace(/_/g, ' ')} cannot be cancelled here. Speak to the hospital.`,
    )
  }

  const refund = await executeRefund(db, id, { trigger })

  return NextResponse.json({
    success: true,
    refund,
    // Repeated at the top level because this is what the app shows the patient,
    // and it should not have to know the shape of every refund outcome to say
    // whether money is coming back.
    refunded: refund.status === 'reversing' || refund.status === 'credited',
    hoursNotice: Math.floor(notice),
    windowHours: REFUND_WINDOW_HOURS,
  })
}
