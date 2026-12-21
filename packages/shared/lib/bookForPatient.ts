/**
 * Booking an appointment for a patient from the staff side, by the Patient ID
 * the patient read out.
 *
 * Used by the hospital app (front desk, clinic admin, hospital admin) and by
 * the doctor app, which both talk to the same route and differ only in what
 * the server lets them set: a doctor's booking is always against themselves,
 * staff may name any doctor at their hospital or leave it for the desk.
 *
 * Separate from admin-api.ts because every call here is a service-role action
 * behind an API route, not a direct Supabase read. A patient's Patient ID
 * cannot be resolved under the caller's own RLS -- staff have no read on a
 * stranger's users row, and should not -- so the lookup has to be a route.
 */
import { supabase } from './supabase'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

async function authHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  return jwt ? { Authorization: `Bearer ${jwt}` } : null
}

/** Which identifier answered the lookup. See the route for why all three are taken. */
export type MatchedOn = 'patient_code' | 'patient_number' | 'phone'

export interface LookedUpPatient {
  id: string
  fullName: string
  /** The six-character code the patient app labels "Patient ID". */
  patientCode: string | null
  /** The hospital record number, `QUE-00123`. A different thing. */
  patientNumber: string | null
  /**
   * Null for a patient with no prior visit to this hospital. The server
   * withholds it rather than failing the lookup, so booking a patient new to
   * the hospital still works -- it just tells you that is what this is.
   */
  phone: string | null
}

export type PatientLookup =
  | { state: 'found'; patient: LookedUpPatient; knownHere: boolean; matchedOn: MatchedOn }
  | { state: 'not_found' }
  | { state: 'error'; message: string }

/**
 * Find the patient to book for. Exact match only, on whichever of three
 * identifiers they offered:
 *
 *   Patient ID       six characters off their Queue profile -- K7M2PQ
 *   Record number    the hospital's own, off a file -- QUE-00123
 *   Phone number     however either side happens to write it
 *
 * One box rather than three, because a desk types whatever the patient says and
 * should not have to classify it first. The server decides by shape, and tries
 * the sensible rewritings of each -- a record number without its dash, a mobile
 * number as 0803..., +234803... or 234803...
 */
export async function lookupPatientByIdForBooking(typed: string): Promise<PatientLookup> {
  const clean = typed.trim()
  if (clean.length < 4) return { state: 'error', message: 'That looks too short to search for' }

  const headers = await authHeader()
  if (!headers) return { state: 'error', message: 'Not signed in' }

  try {
    const res = await fetch(`${API_URL}/api/appointments/for-patient?q=${encodeURIComponent(clean)}`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { state: 'error', message: body?.error ?? 'Could not check that patient' }
    if (!body?.found) return { state: 'not_found' }
    return {
      state: 'found',
      patient: body.patient as LookedUpPatient,
      knownHere: !!body.knownHere,
      matchedOn: (body.matchedOn ?? 'patient_code') as MatchedOn,
    }
  } catch (e) {
    return { state: 'error', message: e instanceof Error ? e.message : 'Network error' }
  }
}

/**
 * What each side may book, which is not the same list.
 *
 * A hospital books a visit to the hospital: in person, or virtual where that
 * applies. A doctor acting alone can arrange two things -- a video consultation
 * or a home visit they make themselves. Seeing a patient inside a hospital
 * clinic is the hospital's booking; a patient presenting to them there arrives
 * through the clinic flow or a referral. The server enforces both lists.
 */
export type HospitalVisitType = 'in-person' | 'virtual'
export type DoctorVisitType = 'virtual' | 'home_visit'
export type VisitType = HospitalVisitType | DoctorVisitType

export interface BookForPatientInput {
  /** The identifier, not a uuid: the server re-resolves it so a caller who
   *  skipped the lookup cannot book against an id it never issued. */
  code: string
  /** YYYY-MM-DD, today or later. */
  date: string
  /** HH:MM. Omitted, the earliest open slot that day is taken, or the day is
   *  booked without a time for the desk to fill in. */
  startTime?: string
  doctorId?: string
  clinicId?: string
  type?: VisitType
  /** Required for `home_visit`: the address the doctor will be travelling to. */
  homeVisitAddress?: string
  /** Required. One of REASON_OPTIONS, or anything else the caller means. */
  reason: string
  /** Optional detail about this particular visit, joined onto the reason. */
  note?: string
  urgency?: 'routine' | 'urgent'
}

/**
 * The reasons a visit gets booked from the staff side, as a list to pick from.
 *
 * A reason is compulsory -- the patient reads it and needs to know whether to
 * fast, bring a card or expect a needle, and the clinic needs to know how long
 * to allow. A list makes that one tap instead of a free-text box that gets
 * filled with "checkup" or left blank.
 *
 * Two lists, because the two sides book different things: a hospital books
 * anything its departments do, while a doctor arranging a video consult or a
 * home visit is not drawing blood or giving an injection down the line.
 */
export const HOSPITAL_REASONS = [
  'New complaint',
  'Follow-up visit',
  'Routine check-up',
  'Vaccination',
  'Antenatal visit',
  'Drug pickup or refill',
  'Lab test or scan',
  'Lab result review',
  'Dressing or wound care',
  'Physiotherapy session',
  'Referral review',
  'Pre-surgery assessment',
  'Post-discharge check',
] as const

export const DOCTOR_REASONS = [
  'Follow-up consultation',
  'New complaint',
  'Lab result review',
  'Drug review or refill',
  'Routine check-up',
  'Post-discharge check',
  'Antenatal check',
  'Second opinion',
] as const

export interface BookedForPatient {
  id: string
  bookingRef: string
  date: string
  startTime: string
  type: VisitType
  patientName: string
  /** False when the day was booked but no real time slot was reserved. Worth
   *  saying out loud on the confirmation, because the patient will see a time
   *  that the desk may still move. */
  slotReserved: boolean
}

export async function bookAppointmentForPatient(
  input: BookForPatientInput,
): Promise<{ ok: true; booking: BookedForPatient } | { ok: false; error: string }> {
  const headers = await authHeader()
  if (!headers) return { ok: false, error: 'Not signed in' }

  try {
    const res = await fetch(`${API_URL}/api/appointments/for-patient`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const body = await res.json().catch(() => ({}))
    // The server's message is written for a person -- the duplicate-booking
    // trigger's text names the clashing reference and the date -- so it is
    // shown as it arrives rather than replaced with something vaguer.
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not book that appointment' }
    return { ok: true, booking: body as BookedForPatient }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}
