/**
 * Sharing care progress with a named person.
 *
 * The shape of the consent, and why it is this shape:
 *
 *   The patient names a recipient by their Patient ID -- the short code that
 *   already exists for linking a dependent -- and chooses how much is shared.
 *   The recipient has to accept. Either side can end it. It expires on its own.
 *
 * All four of those are the difference between a feature and a leak. Health data
 * going to "other patients" is the request this was built for, and a support
 * group is exactly where an open-ended share made in a bad week is still live a
 * year later. So: nothing is readable until accepted, the narrowest scope is the
 * default, and the share dies unless renewed.
 *
 * Every write goes through /api/care-shares rather than straight to the table.
 * The lookup of a six-character code has to be rate-limited or the endpoint
 * enumerates account names, and a recipient must not be able to widen their own
 * scope -- neither is expressible as a row policy.
 */
import { supabase } from './supabase'
import { fmtLocalDate } from './format'
import { dailySeries, type AdherenceSeries, type TaskTime } from './carePlanAdherence'
import type { PlanTask, PlanLog, CarePlanPeriod } from './carePlanProgress'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

async function authHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  return jwt ? { Authorization: `Bearer ${jwt}` } : null
}

/** How much of the record a share exposes. Narrowest first. */
export type ShareScope = 'adherence' | 'adherence_readings' | 'full'
export type ShareStatus = 'pending' | 'active' | 'declined' | 'revoked' | 'expired'
export type ShareRelation = 'doctor' | 'caregiver' | 'patient' | 'family' | 'other'

/**
 * Said to the patient at the moment they choose, in terms of what the other
 * person will actually see -- not in terms of the scope's name, which means
 * nothing to them.
 */
export const SCOPE_COPY: Record<ShareScope, { label: string; detail: string }> = {
  adherence: {
    label: 'Progress only',
    detail: 'How consistently you keep your plan, and your streak. No readings, no task names.',
  },
  adherence_readings: {
    label: 'Progress and readings',
    detail: 'Your consistency, plus the readings you record — blood pressure, sugar, weight.',
  },
  full: {
    label: 'Everything in the plan',
    detail: 'Also the plan itself and what each task is. Task names can reveal your condition.',
  },
}

export const RELATION_COPY: Record<ShareRelation, string> = {
  doctor: 'My doctor',
  caregiver: 'My caregiver',
  patient: 'Another patient',
  family: 'Family',
  other: 'Someone else',
}

export interface CareShare {
  id: string
  patient_id: string
  recipient_id: string
  scope: ShareScope
  status: ShareStatus
  relation: ShareRelation | null
  invited_at: string
  accepted_at: string | null
  expires_at: string
  note: string | null
  /** Filled by the API: who the other party is, for a list the patient can read. */
  otherName: string | null
  otherCode: string | null
  /** True when the signed-in user is the one being shared with. */
  incoming: boolean
}

interface ListResponse { shares: CareShare[] }

/** Both directions in one call: who I share with, and who shares with me. */
export async function listShares(): Promise<{ outgoing: CareShare[]; incoming: CareShare[] } | { error: string }> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  try {
    const res = await fetch(`${API_URL}/api/care-shares`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Could not load your sharing settings.' }
    const all = (body as ListResponse).shares ?? []
    return { outgoing: all.filter(s => !s.incoming), incoming: all.filter(s => s.incoming) }
  } catch {
    return { error: 'No connection. Your sharing settings could not be loaded.' }
  }
}

/** Who a code belongs to, so the patient confirms the person before sharing. */
export async function lookupRecipient(code: string): Promise<
  { id: string; name: string; code: string } | { error: string }
> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  const clean = code.trim().toUpperCase()
  if (clean.length !== 6) return { error: 'A Patient ID is six characters.' }
  try {
    const res = await fetch(`${API_URL}/api/care-shares/lookup?code=${encodeURIComponent(clean)}`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'No account found with that ID.' }
    return { id: body.id, name: body.name, code: body.code }
  } catch {
    return { error: 'No connection.' }
  }
}

export async function inviteShare(input: {
  code: string
  scope: ShareScope
  relation?: ShareRelation
  /** How long the share lasts. 90 days unless the patient picks otherwise. */
  days?: number
  note?: string
}): Promise<{ id: string } | { error: string }> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  try {
    const res = await fetch(`${API_URL}/api/care-shares`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, code: input.code.trim().toUpperCase() }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Could not share with that person.' }
    return { id: body.id }
  } catch {
    return { error: 'No connection. Nothing was shared.' }
  }
}

/** The recipient accepting or declining. Only they can; the API checks which side you are. */
export async function respondToShare(id: string, accept: boolean): Promise<string | null> {
  return patchShare(id, { action: accept ? 'accept' : 'decline' })
}

/** Either side ending it. The patient can also narrow the scope without ending it. */
export async function revokeShare(id: string): Promise<string | null> {
  return patchShare(id, { action: 'revoke' })
}

export async function changeShareScope(id: string, scope: ShareScope): Promise<string | null> {
  return patchShare(id, { action: 'scope', scope })
}

/** Push the expiry out, for a share that is still wanted. */
export async function renewShare(id: string, days = 90): Promise<string | null> {
  return patchShare(id, { action: 'renew', days })
}

async function patchShare(id: string, payload: Record<string, unknown>): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Please sign in again.'
  try {
    const res = await fetch(`${API_URL}/api/care-shares/${id}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return body?.error ?? 'That did not go through.'
    }
    return null
  } catch {
    return 'No connection. Nothing changed.'
  }
}

// ── reading what somebody shared with you ────────────────────────────────────

/**
 * The patient ids whose progress the signed-in user may read.
 *
 * Asked of the database rather than worked out from the share list, because the
 * database is where the decision actually lives: shared_with_me() also enforces
 * the expiry, which a client-side check of `status` would miss for a share that
 * ran out an hour ago and has not been swept yet.
 */
export async function sharedWithMe(minScope: ShareScope = 'adherence'): Promise<string[]> {
  const { data, error } = await supabase.rpc('shared_with_me', { p_min_scope: minScope })
  if (error || !data) return []
  return (data as unknown as (string | { patient_id: string })[])
    .map(r => (typeof r === 'string' ? r : r.patient_id))
}

/** Days left on a share, for the line that says so. Negative means it has run out. */
export function daysLeft(share: Pick<CareShare, 'expires_at'>): number {
  return Math.ceil((new Date(share.expires_at).getTime() - Date.now()) / 86_400_000)
}

/** The sentence a share's row shows about its standing. */
export function shareStanding(share: CareShare): string {
  if (share.status === 'pending') return share.incoming ? 'Waiting for you to accept' : 'Waiting for them to accept'
  if (share.status === 'declined') return 'Declined'
  if (share.status === 'revoked') return 'Stopped'
  if (share.status === 'expired') return 'Expired'
  const d = daysLeft(share)
  if (d <= 0) return 'Expired'
  if (d <= 7) return `Ends in ${d} day${d === 1 ? '' : 's'}`
  return `Ends in ${Math.round(d / 7)} weeks`
}

// ── adherence for a viewer who was not given the plan ────────────────────────

/**
 * The consistency series for somebody who shared their progress with you.
 *
 * Goes through the `shared_care_*` RPCs rather than reading care_plans, because
 * the narrowest share -- "progress only", which is the default -- deliberately
 * does not grant the plan. Those functions return the schedule with titles and
 * conditions stripped: a cadence, a count and a window, which is all the
 * day-by-day rules need and none of what would name a diagnosis.
 *
 * The arithmetic is the same dailySeries() every other surface uses, so a
 * figure quoted to a doctor over a share matches the figure the patient sees in
 * their own app. A second implementation for this path is exactly the drift
 * that having one adherence module exists to prevent.
 */
export async function sharedAdherence(patientId: string, days = 30): Promise<AdherenceSeries | null> {
  const since = new Date()
  since.setDate(since.getDate() - (days - 1))
  const sinceIso = fmtLocalDate(since)

  const [sched, times, logs] = await Promise.all([
    supabase.rpc('shared_care_schedule', { p_patient_id: patientId }),
    supabase.rpc('shared_care_times', { p_patient_id: patientId }),
    supabase.rpc('shared_care_logs', { p_patient_id: patientId, p_since: sinceIso }),
  ])

  const rows = (sched.data ?? []) as unknown as {
    task_id: string; plan_id: string; plan_starts_on: string; cadence: CarePlanPeriod
    times_per_period: number; due_on: string | null; ends_on: string | null; measure: string | null
  }[]
  if (!rows.length) return null

  // A title is required by the PlanTask shape but is never read by the
  // arithmetic. Left empty rather than filled with a placeholder, so any screen
  // that wrongly tries to print one shows nothing instead of a fake name.
  const tasks: PlanTask[] = rows.map(r => ({
    id: r.task_id,
    title: '',
    cadence: r.cadence,
    due_on: r.due_on,
    times_per_period: r.times_per_period,
    ends_on: r.ends_on,
  }))

  // The earliest plan start among the tasks, for the same reason the patient's
  // own chart uses it: a day before any plan began asked for nothing.
  const earliest = rows.map(r => r.plan_starts_on).sort()[0]

  return dailySeries(
    tasks,
    (times.data ?? []) as unknown as TaskTime[],
    (logs.data ?? []) as unknown as PlanLog[],
    earliest,
    days,
  )
}
