import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/supabase/auth-server'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { Errors } from '@/lib/api-error'

// The desk picks how often it is asked; it cannot pick "never". 5 h is the ceiling.
export const REMINDER_INTERVALS = [10, 15, 60, 120, 180, 300] as const

// PATCH /api/hospitals/[id]/bed-space -- separate from /settings so front-desk staff
// (who need to refresh this every shift) can update it without being granted access to
// the rest of hospital Settings, which stays admin-only.
//
// Body is two numbers -- { bedsFree, bedsTotal } -- not a word. A patient deciding
// whether to travel here in an emergency, and a crew deciding where to drive, need
// "2 of 10", not "limited", which means 3 beds at one hospital and 300 at another.
// hospitals.bed_space_status is still what every reader reads; a trigger
// (20261213000003) derives it from these numbers, so nothing downstream changed.
//
// { reminderMinutes } may be sent alone, or alongside the counts, to change how often
// the desk is prompted.
//
// Called cross-origin by the Hospital Expo app (localhost:8083 -> localhost:3000 in
// dev, and the Expo web build in production), with an Authorization header and a
// JSON body, so the browser sends a preflight OPTIONS first. A preflight that comes
// back without the Allow-* headers fails the real request before it is ever sent:
// the app sees a bare "Failed to fetch" with no status and nothing in the server
// log. Same treatment as /api/ambulances and the rest of the app-facing routes.
export async function OPTIONS() {
  return corsOptions()
}

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withCors(await handlePATCH(req, ctx))
}

async function handlePATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // `req` is not optional in practice: without it requireRole only looks at the
  // dashboard's session cookie, and the Expo apps -- which authenticate with a
  // Bearer token and have no cookie -- get a flat 401.
  const auth = await requireRole(['super_admin', 'hospital_admin', 'clinic_admin', 'front_desk'], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth
  const { id } = await params

  if (caller.role !== 'super_admin' && caller.hospitalId !== id) return Errors.forbidden()

  const db = createAdminClient()

  // A clinic_admin/front_desk scoped to some other clinic (e.g. General Surgery)
  // has no reason to touch this -- only the hospital's overall admin, or staff
  // assigned specifically to its emergency clinic, may update bed space.
  if (caller.role === 'clinic_admin' || caller.role === 'front_desk') {
    const { data: hospitalRow } = await db.from('hospitals').select('clinic_model').eq('id', id).single()
    if ((hospitalRow as { clinic_model: string | null } | null)?.clinic_model === 'multi') {
      const { data: erClinic } = await db.from('hospital_clinics')
        .select('id').eq('hospital_id', id).eq('is_emergency', true).maybeSingle()
      if (!erClinic || caller.clinicId !== (erClinic as { id: string }).id) return Errors.forbidden()
    }
  }

  const body = await req.json().catch(() => ({}))
  const update: Record<string, unknown> = {}

  if ('reminderMinutes' in body) {
    const m = Number(body.reminderMinutes)
    if (!REMINDER_INTERVALS.includes(m as typeof REMINDER_INTERVALS[number])) {
      return Errors.validation(`reminderMinutes must be one of: ${REMINDER_INTERVALS.join(', ')}`)
    }
    update.bed_space_reminder_minutes = m
  }

  const hasCounts = 'bedsFree' in body || 'bedsTotal' in body
  if (hasCounts) {
    const free  = Number(body.bedsFree)
    const total = Number(body.bedsTotal)
    if (!Number.isInteger(free) || !Number.isInteger(total) || free < 0 || total < 0) {
      return Errors.validation('bedsFree and bedsTotal must both be whole numbers, zero or more')
    }
    // Entering more free beds than the ward holds is a typo every time, and the one
    // that matters: it inflates the hospital in emergency search.
    if (free > total) return Errors.validation('Free beds cannot be more than total beds')
    if (total === 0) return Errors.validation('Total beds must be at least 1')
    update.beds_free  = free
    update.beds_total = total
    // Stamp the answer here rather than leaving it to the trigger.
    //
    // hospitals_derive_bed_space (20261213000003) only moves
    // bed_space_updated_at when beds_free or beds_total actually CHANGE. But
    // the timestamp means "when did the desk last answer", not "when did the
    // number last move", and the commonest answer in a real hospital is "still
    // 3 of 12". Re-confirming an unchanged count left the timestamp stale, so
    // the prompt -- which has no close button by design -- decided it was still
    // due and reopened the instant it was saved. A desk whose ward happened not
    // to change could not get past it, and could not reach Settings to sign
    // out either: the whole app was bricked by a successful 200.
    //
    // The trigger still wins whenever the counts do change (it sets now() in
    // BEFORE UPDATE), which is the same value, so this only adds the no-change
    // case it deliberately skips.
    update.bed_space_updated_at = new Date().toISOString()
  }

  if (Object.keys(update).length === 0) {
    return Errors.validation('Send bedsFree and bedsTotal, or reminderMinutes')
  }

  const { data, error } = await db.from('hospitals')
    .update(update as never).eq('id', id)
    .select('beds_free, beds_total, bed_space_status, bed_space_updated_at, bed_space_reminder_minutes')
    .single()
  if (error) return Errors.internal(error.message)

  return NextResponse.json({ success: true, ...(data as object) })
}
