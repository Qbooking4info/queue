/**
 * The caregiver side of the app: one person monitoring several clients.
 *
 * Who this is for: a paid home-care worker or community nurse with a handful of
 * unrelated clients. Deliberately NOT the same thing as the caretaker who
 * already exists (lib/api's dependent linking) -- a parent managing a child's
 * account books, pays and cancels AS that child, and a home-care worker must
 * not acquire that standing over eight people by accepting an invitation.
 *
 * So the reach is narrower and explicit:
 *
 *   monitor         -- see the plan, the ticks, the readings, the appointments.
 *   monitor_record  -- also tick a task off and enter a reading, for a client
 *                      who cannot do it themselves.
 *
 * Neither scope can book, pay, cancel, or see anything the client has not been
 * assigned for. That boundary is enforced in the database by
 * my_caregiver_client_ids() and my_caregiver_recordable_ids(), not here; this
 * module is the client of those rules.
 */
import { supabase } from './supabase'
import { todayLocalDate } from './format'
import { loadPlans, promptsFor, type PlanBundle, type TaskPrompt } from './carePlanDue'
import { dailySeries, adherenceTone, type AdherenceSeries, type TaskTime } from './carePlanAdherence'
import { getLatestReadings, type Reading, type MeasureKind } from './readings'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

async function authHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  return jwt ? { Authorization: `Bearer ${jwt}` } : null
}

export type AssignmentScope = 'monitor' | 'monitor_record'
export type AssignmentStatus = 'pending' | 'active' | 'declined' | 'ended'

export const SCOPE_COPY: Record<AssignmentScope, { label: string; detail: string }> = {
  monitor: {
    label: 'Watch only',
    detail: 'They can see the plan, what has been kept, and the readings. They cannot enter anything.',
  },
  monitor_record: {
    label: 'Watch and record',
    detail: 'They can also tick tasks off and enter readings on your behalf.',
  },
}

export interface CaregiverProfile {
  id: string
  caregiver_code: string
  kind: 'professional' | 'family'
  qualification: string | null
  verification: 'unverified' | 'pending' | 'verified' | 'rejected'
  is_active: boolean
}

export interface Assignment {
  id: string
  caregiver_id: string
  client_id: string
  status: AssignmentStatus
  scope: AssignmentScope
  invited_by: 'caregiver' | 'client'
  relationship: string | null
  note: string | null
  invited_at: string
  accepted_at: string | null
  /** Filled by the API, so a list reads as people rather than uuids. */
  clientName: string | null
  clientCode: string | null
  caregiverName: string | null
  caregiverCode: string | null
  /**
   * Whether anybody checked this caregiver's licence, carried through to the
   * client's screen. 'unverified' is the only value this build ever produces,
   * and the screen says so in those words: a patient deciding whether to let a
   * stranger into their medical record must not be shown an absence of
   * information as though it were a pass.
   */
  caregiverVerification: 'unverified' | 'pending' | 'verified' | 'rejected'
  /** What the caregiver says they are qualified as. Self-asserted, unchecked. */
  caregiverQualification: string | null
}

/** The signed-in user's caregiver record, or null if they are not one. */
export async function getMyCaregiverProfile(): Promise<CaregiverProfile | null> {
  const { data } = await supabase
    .from('caregivers')
    .select('id, caregiver_code, kind, qualification, verification, is_active')
    .maybeSingle()
  return (data as unknown as CaregiverProfile) ?? null
}

/**
 * Whether to offer the caregiver mode at all.
 *
 * Asked of the database through a SECURITY DEFINER function rather than by
 * reading the caregivers table: a direct read under RLS returns zero rows both
 * when the caller is not a caregiver and when a policy is wrong, and those two
 * are indistinguishable. The app has been bitten by exactly that before, which
 * is why the project rule says role lookups go through an RPC.
 */
export async function amICaregiver(): Promise<boolean> {
  const { data, error } = await supabase.rpc('am_i_caregiver')
  if (error) return false
  return data === true
}

// ── becoming one, and the roster ─────────────────────────────────────────────

export async function registerAsCaregiver(input: {
  kind?: 'professional' | 'family'
  qualification?: string
}): Promise<{ code: string } | { error: string }> {
  return post('/api/caregiver/register', input) as Promise<{ code: string } | { error: string }>
}

/** The caregiver's clients, and the invitations waiting on either side. */
export async function listClients(): Promise<
  { active: Assignment[]; pending: Assignment[] } | { error: string }
> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  try {
    const res = await fetch(`${API_URL}/api/caregiver/clients`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Could not load your clients.' }
    const all = (body.assignments ?? []) as Assignment[]
    return {
      active: all.filter(a => a.status === 'active'),
      pending: all.filter(a => a.status === 'pending'),
    }
  } catch {
    return { error: 'No connection.' }
  }
}

/** The caregivers a patient has, from the patient's side of the app. */
export async function listMyCaregivers(): Promise<
  { active: Assignment[]; pending: Assignment[] } | { error: string }
> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  try {
    const res = await fetch(`${API_URL}/api/caregiver/clients?as=client`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Could not load your caregivers.' }
    const all = (body.assignments ?? []) as Assignment[]
    return {
      active: all.filter(a => a.status === 'active'),
      pending: all.filter(a => a.status === 'pending'),
    }
  } catch {
    return { error: 'No connection.' }
  }
}

/**
 * Invite the other side. A caregiver supplies a client's Patient ID; a patient
 * supplies a caregiver's Caregiver ID. Which one is inferred from `as`, and the
 * server checks it against who the caller actually is.
 */
export async function inviteAssignment(input: {
  code: string
  as: 'caregiver' | 'client'
  scope?: AssignmentScope
  relationship?: string
  note?: string
}): Promise<{ id: string } | { error: string }> {
  return post('/api/caregiver/clients', { ...input, code: input.code.trim().toUpperCase() }) as
    Promise<{ id: string } | { error: string }>
}

export async function respondToAssignment(id: string, accept: boolean): Promise<string | null> {
  const r = await patch(`/api/caregiver/clients/${id}`, { action: accept ? 'accept' : 'decline' })
  return r
}

/** Either side can end it; only the client can change the scope. */
export async function endAssignment(id: string): Promise<string | null> {
  return patch(`/api/caregiver/clients/${id}`, { action: 'end' })
}

export async function setAssignmentScope(id: string, scope: AssignmentScope): Promise<string | null> {
  return patch(`/api/caregiver/clients/${id}`, { action: 'scope', scope })
}

async function post(path: string, payload: unknown): Promise<unknown> {
  const headers = await authHeader()
  if (!headers) return { error: 'Please sign in again.' }
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'That did not go through.' }
    return body
  } catch {
    return { error: 'No connection.' }
  }
}

async function patch(path: string, payload: unknown): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Please sign in again.'
  try {
    const res = await fetch(`${API_URL}${path}`, {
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

// ── what the caregiver actually looks at ─────────────────────────────────────

export interface ClientOverview {
  clientId: string
  name: string | null
  code: string | null
  scope: AssignmentScope
  plans: PlanBundle[]
  series: AdherenceSeries | null
  /** Outstanding occurrences today, which is what makes a client need attention. */
  outstanding: number
  dueToday: TaskPrompt[]
  latest: Partial<Record<MeasureKind, Reading>>
  /** The soonest appointment, so the caregiver knows what is coming. */
  nextAppointment: { id: string; date: string; startTime: string | null; hospitalName: string | null } | null
}

/**
 * One client's whole picture.
 *
 * Reads through RLS with the client's id as a narrowing filter, never as the
 * authorisation: an id the caregiver has no assignment for comes back empty,
 * because my_caregiver_client_ids() does not contain it.
 */
export async function getClientOverview(
  assignment: Pick<Assignment, 'client_id' | 'scope' | 'clientName' | 'clientCode'>,
  days = 14,
): Promise<ClientOverview> {
  const clientId = assignment.client_id

  const [{ plans, times, logs }, latest, apptRes] = await Promise.all([
    loadPlans(clientId),
    getLatestReadings(clientId),
    supabase.from('appointments')
      .select('id, appointment_date, start_time, hospital:hospitals(name)')
      .eq('patient_id', clientId)
      .gte('appointment_date', todayLocalDate())
      .not('status', 'in', '(cancelled,completed,no_show)')
      .order('appointment_date').limit(1).maybeSingle(),
  ])

  const allTasks = plans.flatMap(p => p.tasks)
  const earliest = plans.map(p => p.starts_on).sort()[0]
  const series = plans.length ? dailySeries(allTasks, times as TaskTime[], logs, earliest, days) : null
  const dueToday = promptsFor(plans, times as TaskTime[], logs)

  const appt = apptRes.data as unknown as
    { id: string; appointment_date: string; start_time: string | null; hospital: { name: string } | null } | null

  return {
    clientId,
    name: assignment.clientName ?? null,
    code: assignment.clientCode ?? null,
    scope: assignment.scope,
    plans,
    series,
    outstanding: dueToday.length,
    dueToday,
    latest,
    nextAppointment: appt
      ? {
          id: appt.id,
          date: appt.appointment_date,
          startTime: appt.start_time ? appt.start_time.slice(0, 5) : null,
          hospitalName: appt.hospital?.name ?? null,
        }
      : null,
  }
}

/**
 * Order the roster by who needs attention, not alphabetically.
 *
 * A caregiver opening the app at 2pm with eight clients needs the one who has
 * missed today's doses at the top. Sorted by outstanding count, then by how
 * poorly the window has gone, then by name so the order is stable between
 * refreshes when nothing is outstanding.
 */
export function rankClients(rows: ClientOverview[]): ClientOverview[] {
  const toneRank = { poor: 0, partial: 1, good: 2, none: 3 } as const
  return rows.slice().sort((a, b) =>
    b.outstanding - a.outstanding
    || toneRank[adherenceTone(a.series?.pct ?? null)] - toneRank[adherenceTone(b.series?.pct ?? null)]
    || (a.name ?? '').localeCompare(b.name ?? ''))
}
