import { supabase, publicDb } from './supabase'
import type { Hospital, Doctor, Appointment, TimeSlot } from '../types/database'
import { todayLocalDate } from './format'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

// ── Hospitals ────────────────────────────────────────────────────────────────

export type BedSpaceStatus = 'enough' | 'limited' | 'very_limited' | 'none' | 'unknown'

export type HospitalWithDoctors = Hospital & { latitude?: number | null; longitude?: number | null } & {
  doctors: Doctor[]
  daily_booking_limit?: number | null
  approval_mode?: string | null
  requires_referral?: boolean | null
  opd_fee?: number | null
  clinic_model?: string | null
  is_24_hours?: boolean | null
  bed_space_status?: BedSpaceStatus | null
  bed_space_updated_at?: string | null
  hospital_specialties?: { specialty: { name: string; icon: string | null } | null }[]
  services?: { name: string; is_active: boolean | null }[]
}

// Explicit column lists, not '*' -- doctors and hospitals are both readable
// by anon (public directory RLS policy), and '*' would pull doctors.email,
// auth_user_id, user_id, mdcn_number and hospitals.email/registration_number/
// mdcn_accreditation. Keep in sync with web/src/lib/public-hospital-select.ts;
// the two can't share a module across the mobile/web boundary (see Task 13).
const DOCTOR_SELECT = 'id, full_name, title, level, qualification, bio, avatar_url, ' +
  'years_experience, consultation_fee, virtual_fee, accepts_virtual, ' +
  'avg_rating, review_count, availability_status, clinic_id, ' +
  'specialty:specialties!doctors_specialty_id_fkey(name, icon)'

const HOSPITAL_SELECT = 'id, name, slug, address, city, state, country, phone, whatsapp, ' +
  'type, description, logo_url, cover_url, latitude, longitude, ' +
  'accepts_virtual, emergency_hours, opd_fee, avg_rating, review_count, is_verified, ' +
  'is_24_hours, daily_booking_limit, approval_mode, requires_referral, clinic_model, ' +
  'bed_space_status, bed_space_updated_at, ' +
  `doctors(${DOCTOR_SELECT}), ` +
  'hospital_specialties(specialty:specialties!hospital_specialties_specialty_id_fkey(name, icon)), ' +
  'services(name, is_active)'

// For embedding a hospital under an appointment row -- deliberately not the fuller
// HOSPITAL_SELECT above (which nests the hospital's entire doctor roster/specialties/
// services, wasteful here) and deliberately not '*' (this is queried via the
// *authenticated* client, not publicDb -- '*' would still pull hospitals.email/
// registration_number/mdcn_accreditation for the caller's own device even though the
// anon-key path already excludes them; see 20260726000004_column_privacy_doctors_hospitals_v2.sql).
const APPOINTMENT_HOSPITAL_SELECT = 'id, name, slug, address, city, state, phone, whatsapp, ' +
  // allow_self_check_in (20261121000009) decides whether the patient is
  // offered a "I have arrived" button or told to see the desk. Reading it here
  // means the screen never offers a check-in the server will refuse.
  'latitude, longitude, opd_fee, is_24_hours, emergency_hours, allow_self_check_in'

// Routed through a cached Next.js API route (60s edge cache) instead of
// querying Supabase directly — this is the highest-volume read in the app
// (every screen that shows the hospital directory), and the underlying data
// changes on the order of hours, not seconds. Falls back to a direct
// Supabase query if the API route is unreachable.
export async function getHospitals(search?: string, opts?: { specialtyId?: string }): Promise<HospitalWithDoctors[]> {
  const specialtyId = opts?.specialtyId
  if (API_URL) {
    try {
      const qs = new URLSearchParams()
      if (search?.trim()) qs.set('search', search.trim())
      if (specialtyId) qs.set('specialtyId', specialtyId)
      const suffix = qs.toString() ? `?${qs.toString()}` : ''
      const res = await fetch(`${API_URL}/api/public/hospitals${suffix}`)
      if (res.ok) return (await res.json()) as HospitalWithDoctors[]
    } catch {
      // fall through to direct query below
    }
  }

  // specialtyId turns the hospital_specialties embed into an inner join filtered
  // on that specialty -- only hospitals that explicitly registered it, same
  // reasoning as web/src/app/api/public/hospitals/route.ts (this is the
  // direct-query fallback for when API_URL is unreachable).
  const select = specialtyId
    ? HOSPITAL_SELECT.replace('hospital_specialties(', 'hospital_specialties!inner(')
    : HOSPITAL_SELECT

  let query = publicDb
    .from('hospitals')
    .select(select)
    .eq('is_active', true)
    .order('avg_rating', { ascending: false })

  if (search?.trim()) {
    query = query.ilike('name', `%${search.trim()}%`)
  }
  if (specialtyId) {
    query = query.eq('hospital_specialties.specialty_id', specialtyId)
  }

  const { data } = await query
  return (data as any[]) ?? []
}

export async function getHospitalById(id: string): Promise<HospitalWithDoctors | null> {
  if (API_URL) {
    try {
      const res = await fetch(`${API_URL}/api/public/hospitals/${id}`)
      if (res.ok) return (await res.json()) as HospitalWithDoctors
    } catch {
      // fall through to direct query below
    }
  }

  const { data } = await publicDb
    .from('hospitals')
    .select(HOSPITAL_SELECT)
    .eq('id', id)
    .single()
  return data as any
}

// ── Specialties ──────────────────────────────────────────────────────────────
// The real specialties table -- distinct from the static, hand-picked array in
// data/index.ts that drives HomeScreen's existing quick-pick grid (icons/labels
// that don't map 1:1 to real specialty rows/ids). Used for real ID-based
// filtering (hospitals-by-specialty, doctors-by-specialty), not that grid.

export interface SpecialtyRow { id: string; name: string; icon: string | null; slug: string }

export async function getSpecialties(): Promise<SpecialtyRow[]> {
  const { data } = await publicDb
    .from('specialties')
    .select('id, name, icon, slug')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
  return (data as SpecialtyRow[]) ?? []
}

// ── Clinics ──────────────────────────────────────────────────────────────────

export type Clinic = {
  id:                  string
  hospital_id:         string
  name:                string
  description:         string | null
  is_opd:              boolean
  is_active:           boolean
  is_emergency:        boolean
  sort_order:          number | null
  daily_booking_limit: number | null
  service_tags:        string[]
  min_age:             number | null
  max_age:             number | null
  gender_restriction:  'male' | 'female' | null
}

export async function getClinicsForHospital(hospitalId: string): Promise<Clinic[]> {
  const { data } = await publicDb
    .from('hospital_clinics')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
  return ((data ?? []) as any[]).map(c => ({ ...c, is_emergency: c.is_emergency ?? false })) as Clinic[]
}

// A clinic explicitly flagged is_emergency always wins. If none is flagged — e.g. a hospital
// admin created an "Accident and Emergency" clinic but never hit the "Set as Emergency Dept"
// toggle — fall back to name matching so emergency routing still works out of the box instead
// of silently dropping the booking into the unassigned bucket.
const EMERGENCY_NAME_PATTERN = /accident.*emergency|emergency.*(dept|department|room|ward|unit)|\ba\s*&\s*e\b|casualty|trauma\s*(centre|center|unit)/i

export function findEmergencyClinic(clinics: Clinic[]): Clinic | null {
  return clinics.find(c => c.is_emergency) ?? clinics.find(c => EMERGENCY_NAME_PATTERN.test(c.name)) ?? null
}

// ── Operating hours ──────────────────────────────────────────────────────────

export interface DayHours { day: number; open: string; close: string; closed: boolean }

// Mirrors the web dashboard's default: Mon–Sat 08:00–18:00 open, Sunday closed
function defaultDayHours(): DayHours[] {
  return Array.from({ length: 7 }, (_, day) => ({ day, open: '08:00', close: '18:00', closed: day === 0 }))
}

export async function getHospitalHours(hospitalId: string): Promise<DayHours[]> {
  const { data } = await publicDb
    .from('hospital_operating_hours')
    .select('day_of_week, open_time, close_time, is_closed')
    .eq('hospital_id', hospitalId)
  const byDay = new Map((data ?? []).map((r: any) => [r.day_of_week, r]))
  return defaultDayHours().map(d => {
    const r = byDay.get(d.day)
    if (!r) return d
    return { day: d.day, open: r.open_time.slice(0, 5), close: r.close_time.slice(0, 5), closed: r.is_closed }
  })
}

// isCustom=false means the clinic never set its own hours — callers should fall back
// to the hospital's own hours instead of treating the returned defaults as authoritative.
export async function getClinicHours(clinicId: string): Promise<{ hours: DayHours[]; isCustom: boolean }> {
  const { data } = await publicDb
    .from('hospital_clinic_hours')
    .select('day_of_week, open_time, close_time, is_closed')
    .eq('clinic_id', clinicId)
  const rows = data ?? []
  const byDay = new Map(rows.map((r: any) => [r.day_of_week, r]))
  const hours = defaultDayHours().map(d => {
    const r = byDay.get(d.day)
    if (!r) return d
    return { day: d.day, open: r.open_time.slice(0, 5), close: r.close_time.slice(0, 5), closed: r.is_closed }
  })
  return { hours, isCustom: rows.length > 0 }
}

export function isOpenNow(hours: DayHours[], is24Hours?: boolean | null): boolean {
  if (is24Hours) return true
  const now = new Date()
  const today = hours.find(h => h.day === now.getDay())
  if (!today || today.closed) return false
  const nowMins = now.getHours() * 60 + now.getMinutes()
  const [oh, om] = today.open.split(':').map(Number)
  const [ch, cm] = today.close.split(':').map(Number)
  return nowMins >= oh * 60 + om && nowMins < ch * 60 + cm
}

// ── Doctors ──────────────────────────────────────────────────────────────────

export async function getDoctorsByHospital(hospitalId: string): Promise<Doctor[]> {
  const { data } = await publicDb
    .from('doctors')
    .select(DOCTOR_SELECT)
    .eq('hospital_id', hospitalId)
    .eq('is_active', true)
    .order('avg_rating', { ascending: false })
  return (data as any) ?? []
}

// ── Time slots ───────────────────────────────────────────────────────────────

export async function getAvailableSlots(
  doctorId: string, date: string, isVirtual = false
): Promise<TimeSlot[]> {
  const { data } = await publicDb
    .from('time_slots')
    .select('*')
    .eq('doctor_id', doctorId)
    .eq('slot_date', date)
    .eq('is_available', true)
    .eq('is_virtual', isVirtual)
    .order('start_time')
  return data ?? []
}

// ── Daily booking limit check ─────────────────────────────────────────────────
// Server computes the limit comparison itself (see get_daily_booking_count
// migration) and returns only whether the day is full, not the exact count.

export async function isDailyBookingLimitReached(
  hospitalId: string, date: string, clinicId?: string
): Promise<boolean> {
  const { data } = await publicDb.rpc('get_daily_booking_count', {
    p_hospital_id: hospitalId,
    p_date:        date,
    p_clinic_id:   clinicId ?? null,
  })
  return (data as boolean) ?? false
}

// ── Booking references ───────────────────────────────────────────────────────

/**
 * `${prefix}-${Date.now().toString().slice(-6)}` was the old scheme: the low 6
 * digits of epoch-ms wrap every 10^6 ms, so any two bookings made ~16m 40s
 * apart collide outright, and concurrent bookings in the same millisecond
 * always do. The web walk-in route already moved off this (randomBytes(4));
 * mobile is the last caller, and it has no `crypto` module, so this uses
 * Math.random — a booking ref only needs to be collision-resistant, not
 * unguessable (nothing authorizes off it).
 *
 * 8 base36 chars ≈ 2.8e12 values, so a collision needs ~2 million bookings
 * before it's even likely.
 */
function bookingRefFor(prefix: string): string {
  const rand = () => Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0')
  return `${prefix}-${(rand() + rand()).toUpperCase()}`
}

// ── Appointments ─────────────────────────────────────────────────────────────

export interface AppointmentDoctor {
  id: string
  full_name: string
  title: string | null
  qualification: string | null
  bio: string | null
  avatar_url: string | null
  years_experience: number | null
  consultation_fee: number | null
  virtual_fee: number | null
  accepts_virtual: boolean | null
  avg_rating: number | null
  review_count: number | null
  availability_status: string | null
  clinic_id: string | null
  specialty: { name: string; icon: string | null } | null
}

export interface AppointmentHospital {
  id: string
  name: string
  slug: string | null
  address: string | null
  city: string | null
  state: string | null
  phone: string | null
  whatsapp: string | null
  latitude: number | null
  longitude: number | null
  opd_fee: number | null
  is_24_hours: boolean | null
  emergency_hours: boolean | null
  /** Optional: absent until 20261121000009 is applied, false unless the
   *  hospital has opted in. */
  allow_self_check_in?: boolean | null
}

export type AppointmentWithRelations = Appointment & {
  doctor:   AppointmentDoctor   | null
  hospital: AppointmentHospital | null
  clinic:   Clinic              | null
  patient:  { id: string; full_name: string } | null
}

// Same column-privacy reasoning as DOCTOR_SELECT/APPOINTMENT_HOSPITAL_SELECT above --
// queried via the authenticated client (RLS already scopes the *row* to the caller's
// own appointments), but the embedded doctor/hospital columns still need their own
// allowlist so a patient's device doesn't receive staff login emails/MDCN numbers/
// hospital registration numbers for every doctor and hospital on their appointments.
// patient is just id+name -- enough to show a "for: {name}" tag on a linked
// dependent's booking (readable via the "Caretakers can read linked dependent
// profile" users policy, 20260827000001) without over-fetching their profile.
const APPOINTMENT_SELECT = `*, doctor:doctors!appointments_doctor_id_fkey(${DOCTOR_SELECT}), ` +
  `hospital:hospitals!appointments_hospital_id_fkey(${APPOINTMENT_HOSPITAL_SELECT}), ` +
  'clinic:hospital_clinics!appointments_clinic_id_fkey(*), ' +
  'patient:users!appointments_patient_id_fkey(id, full_name)'

// No .eq('patient_id', ...) filter -- RLS (current_patient_ids(), see
// 20260827000001_dependent_account_linking.sql) already scopes this to the
// caller's own appointments AND any linked dependents' appointments, so this
// naturally returns a merged list once dependents are linked. Must use the
// authenticated supabase client so RLS can verify the user session.
export async function getPatientAppointments(): Promise<Result<AppointmentWithRelations[]>> {
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .order('appointment_date', { ascending: false })
  if (error) {
    console.warn('[getPatientAppointments]', error.message, error.details)
    return { ok: false, error: error.message }
  }
  return { ok: true, data: (data as any[]) ?? [] }
}

export async function getAppointmentById(appointmentId: string): Promise<AppointmentWithRelations | null> {
  const { data } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .eq('id', appointmentId)
    .single()
  return (data as any) ?? null
}

export async function getNextAppointment(
  patientId: string
): Promise<AppointmentWithRelations | null> {
  const today = todayLocalDate()
  const { data } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .eq('patient_id', patientId)
    .gte('appointment_date', today)
    .in('status', ['confirmed', 'pending'])
    .order('appointment_date', { ascending: true })
    .order('start_time',       { ascending: true })
    .limit(1)
    .single()
  return data as any
}

/**
 * How many upcoming appointments this patient has, counting the next one.
 *
 * The home screen shows a single "next visit" card, which was the whole story
 * while a patient could only hold one live booking per hospital. Now that a
 * course of treatment can be booked in one go -- and that staff and doctors can
 * book dates into it from their side -- a patient can have three visits ahead
 * of them and see only the soonest. The count is what lets that card say so.
 *
 * Head-only, so it costs a count and not a second page of rows. Same date and
 * status window as getNextAppointment, so the two can never disagree about
 * whether something is upcoming.
 */
export async function countUpcomingAppointments(patientId: string): Promise<number> {
  const today = todayLocalDate()
  const { count } = await supabase
    .from('appointments')
    .select('id', { count: 'exact', head: true })
    .eq('patient_id', patientId)
    .gte('appointment_date', today)
    .in('status', ['confirmed', 'pending'])
  return count ?? 0
}

// The patient's own appointment that's actually IN the queue today (checked in
// or already being seen) -- disjoint from getNextAppointment's 'confirmed'/
// 'pending' filter by construction, so the two never both match the same row.
// Drives the home screen's live queue card in place of the generic booking CTA.
//
// A virtual consultation never goes through check-in at all -- it moves
// straight from 'confirmed' to 'in_progress' the moment the doctor starts the
// call (POST /api/virtual/token), so check_in_date stays null for it forever.
// The original check_in_date-only filter made an in-progress virtual call
// invisible on the home screen the instant it started -- neither this nor
// getNextAppointment's 'confirmed'/'pending' filter would match it, so a
// patient with no other way back in (see VideoCallScreen's join banner) had
// no way to even find the appointment again. The .or() below keeps the
// original in-person path unchanged and adds a second, check-in-independent
// match for a virtual call that's actually in progress.
export async function getActiveQueueAppointment(
  patientId: string
): Promise<AppointmentWithRelations | null> {
  const today = todayLocalDate()
  const { data } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .eq('patient_id', patientId)
    .or(`and(check_in_date.eq.${today},status.in.(checked_in,in_progress)),and(type.eq.virtual,status.eq.in_progress)`)
    .order('checked_in_at', { ascending: true })
    .limit(1)
    .single()
  return data as any
}

// ── Create appointment (doctor-specific / virtual) ────────────────────────────

export type BookingResult =
  | { ok: true; id: string; bookingRef: string; approvalStatus: string; originalCompleted?: boolean; duplicate?: boolean }
  | { ok: false; error: string }

// A dropped-connection retry of the SAME emergency submission is blocked by
// check_emergency_booking_resubmit() (20260923000001) rather than allowed to
// insert a second, separately-billed booking. Shared by createAppointment and
// createHospitalAppointment (both reachable with urgency: 'emergency', from
// BookingFlowScreen's toggle and EmergencyBookingScreen respectively) to
// recover that block as a success instead of surfacing a scary "booking
// failed" to a patient mid-emergency: the trigger reports the existing
// booking's id via the DETAIL clause (Postgrest surfaces it as error.details),
// so fetch that row and hand it back exactly like a normal success -- the
// patient lands on the same confirmation screen either way.
async function recoverDuplicateEmergencyBooking(error: { code?: string; message: string; details?: string }): Promise<BookingResult | null> {
  if (error.code !== '23505' || !error.message.includes('Duplicate emergency booking submission') || !error.details) return null
  const { data: existing } = await supabase
    .from('appointments')
    .select('id, booking_ref, approval_status')
    .eq('id', error.details)
    .single()
  if (!existing) return null
  return { ok: true, id: existing.id, bookingRef: existing.booking_ref, approvalStatus: existing.approval_status, duplicate: true }
}

/**
 * A new booking starts as `pending` and is not a real booking until it is paid
 * for.
 *
 * Payment comes first now: the patient pays, and the payment is what promotes
 * the row to `confirmed` (web/src/lib/payments-settle.ts, which every settling
 * path shares). A row that is never paid for is cancelled by the hold sweep in
 * /api/payments/reconcile, so nobody keeps a booking they did not pay for.
 *
 * The row still has to be created BEFORE the money moves, because Paystack
 * checkout is an external page the patient can abandon: something durable has
 * to exist for the webhook, the verify call and the reconcile sweep to settle
 * against, and `payments.appointment_id` is that key everywhere in this system.
 * It also holds the slot while they are paying, which is what stops two people
 * paying for one arrival window.
 *
 * The one exception is an emergency, which is confirmed on creation with no
 * payment gate. Nobody is turned away from an emergency over money, and a
 * sweep that could cancel an emergency booking for non-payment would be
 * indefensible -- so the sweep excludes them too.
 */
function initialStatusFor(urgency?: string): 'pending' | 'confirmed' {
  return urgency === 'emergency' ? 'confirmed' : 'pending'
}

export async function createAppointment(payload: {
  patientId:           string
  doctorId:            string
  hospitalId:          string
  slotId:              string | null
  date:                string
  startTime:           string
  type:                'in-person' | 'virtual'
  reason:              string
  urgency?:            'routine' | 'urgent' | 'emergency'
  symptomDescription?: string
  clinicId?:           string
  dependentId?:        string
  approvalMode?:       string    // 'auto' | 'manual' — from hospital settings
  paymentMethod?:      string
}): Promise<BookingResult> {
  const bookingRef     = bookingRefFor('QUE')
  const approvalStatus = payload.approvalMode === 'manual' ? 'pending_approval' : 'auto_approved'
  // Was: confirmed as soon as the hospital auto-approves, paid or not. Payment
  // is what confirms a booking now -- see initialStatusFor above.
  const status         = initialStatusFor(payload.urgency)

  const { data, error } = await supabase
    .from('appointments')
    .insert({
      patient_id:           payload.patientId,
      doctor_id:            payload.doctorId,
      hospital_id:          payload.hospitalId,
      slot_id:              payload.slotId,
      clinic_id:            payload.clinicId ?? null,
      appointment_date:     payload.date,
      start_time:           payload.startTime,
      type:                 payload.type,
      reason:               payload.reason,
      urgency:              payload.urgency ?? 'routine',
      symptom_description:  payload.symptomDescription ?? null,
      dependent_id:         payload.dependentId ?? null,
      status,
      approval_status:      approvalStatus,
      booking_mode:         'doctor',
      booking_ref:          bookingRef,
      refund_pct:           100,
      payment_method:       payload.paymentMethod ?? 'card',
    })
    .select('id, booking_ref')
    .single()

  if (error) {
    console.warn('[createAppointment]', error.message, error.code)
    const recovered = await recoverDuplicateEmergencyBooking(error)
    if (recovered) return recovered
    return { ok: false, error: error.message }
  }
  return { ok: true, id: data.id, bookingRef: data.booking_ref, approvalStatus }
}

// ── Create hospital-level (OPD / in-person) appointment ──────────────────────

export async function createHospitalAppointment(payload: {
  patientId:           string
  hospitalId:          string
  date:                string
  startTime:           string
  reason:              string
  urgency?:            'routine' | 'urgent' | 'emergency'
  symptomDescription?: string
  evidenceUrl?:        string
  clinicId?:           string
  serviceId?:          string
  dependentId?:        string
  approvalMode?:       string
  opdFee?:             number
  type?:               'in-person' | 'virtual'
  paymentMethod?:      string
}): Promise<BookingResult> {
  const bookingRef     = bookingRefFor('OPD')
  const approvalStatus = payload.approvalMode === 'manual' ? 'pending_approval' : 'auto_approved'
  const status         = initialStatusFor(payload.urgency)

  const { data, error } = await supabase
    .from('appointments')
    .insert({
      patient_id:           payload.patientId,
      doctor_id:            null,
      hospital_id:          payload.hospitalId,
      clinic_id:            payload.clinicId ?? null,
      service_id:           payload.serviceId ?? null,
      appointment_date:     payload.date,
      start_time:           payload.startTime,
      type:                 payload.type ?? 'in-person',
      reason:               payload.reason,
      urgency:              payload.urgency ?? 'routine',
      symptom_description:  payload.symptomDescription ?? null,
      evidence_url:         payload.evidenceUrl ?? null,
      dependent_id:         payload.dependentId ?? null,
      status,
      approval_status:      approvalStatus,
      booking_mode:         'hospital',
      booking_ref:          bookingRef,
      refund_pct:           100,
      payment_method:       payload.paymentMethod ?? 'card',
    })
    .select('id, booking_ref')
    .single()

  if (error) {
    console.warn('[createHospitalAppointment]', error.message, error.code)
    const recovered = await recoverDuplicateEmergencyBooking(error)
    if (recovered) return recovered
    return { ok: false, error: error.message }
  }
  return { ok: true, id: data.id, bookingRef: data.booking_ref, approvalStatus }
}

// ── Direct-to-doctor booking (no hospital involved) ───────────────────────────
// A patient books a doctor's own independent practice directly -- virtual
// consult or home visit -- bypassing any hospital. `doctorUserId` is the
// doctor's users.id (their "Doctor ID"), not a doctors.id: a fully
// independent doctor with zero hospital links has no doctors row to point
// at (see 20260817000001_direct_doctor_booking.sql). Always starts 'pending'
// / 'pending_review' -- the doctor reviews and approves/rejects it
// themselves (PATCH /api/appointments/direct/[id]), there's no
// approval_mode/auto-approve concept for direct bookings.

export interface IndependentDoctor {
  userId: string
  fullName: string
  avatarUrl: string | null
  /** Only for choosing a fallback avatar when avatarUrl is null. */
  gender: string | null
  title: string | null
  level: string | null
  avgRating: number | null
  reviewCount: number | null
  specialty: { name: string; icon: string | null } | null
  bio: string | null
  qualification: string | null
  yearsExperience: number | null
  // Every hospital this doctor is actively linked to -- empty for a fully
  // independent doctor with zero hospital links. Not just direct-booking
  // doctors show up here any more (see GET /api/public/doctors/search) --
  // a hospital-only doctor has acceptsDirectVirtual/HomeVisit both false and
  // must be booked by going through one of these hospitals instead.
  // city/state/coords come along so the search can filter by area and sort by
  // distance: a doctor has no location of their own, theirs is wherever they
  // practise, and that may be more than one place.
  hospitals: {
    id: string
    name: string
    city?: string | null
    state?: string | null
    latitude?: number | null
    longitude?: number | null
  }[]
  virtualFee: number | null
  homeVisitFee: number | null
  acceptsDirectVirtual: boolean
  acceptsDirectHomeVisit: boolean
  phone: string | null
}

export interface IndependentDoctorProfile extends IndependentDoctor {
  documents: { id: string; title: string; url: string | null }[]
}

// Redaction (phone visibility) only happens server-side in the API route --
// deliberately no client-side Supabase-query fallback here, unlike the other
// public-data getters in this file, since replicating that check client-side
// would mean shipping the raw phone column to any anon-key holder regardless
// of the doctor's show_phone_to_patients setting.
/** States and areas that actually have hospitals in them. See /api/public/areas. */
export interface AreaOption { name: string; count: number }

export async function listAreaStates(): Promise<{ states: AreaOption[]; hasLga: boolean }> {
  if (!API_URL) return { states: [], hasLga: false }
  try {
    const res = await fetch(`${API_URL}/api/public/areas`)
    if (!res.ok) return { states: [], hasLga: false }
    const body = await res.json()
    return { states: (body.states ?? []) as AreaOption[], hasLga: !!body.hasLga }
  } catch {
    return { states: [], hasLga: false }
  }
}

export async function listAreasInState(
  state: string,
): Promise<{ cities: AreaOption[]; lgas: AreaOption[] }> {
  if (!API_URL) return { cities: [], lgas: [] }
  try {
    const res = await fetch(`${API_URL}/api/public/areas?state=${encodeURIComponent(state)}`)
    if (!res.ok) return { cities: [], lgas: [] }
    const body = await res.json()
    return { cities: (body.cities ?? []) as AreaOption[], lgas: (body.lgas ?? []) as AreaOption[] }
  } catch {
    return { cities: [], lgas: [] }
  }
}

export async function searchIndependentDoctors(params?: {
  q?: string
  specialtyId?: string
  visitType?: 'virtual' | 'home_visit'
  /** Where they practise. Matches if ANY of their hospitals is there. */
  state?: string
  city?: string
}): Promise<IndependentDoctor[]> {
  if (!API_URL) return []
  try {
    const qs = new URLSearchParams()
    if (params?.q) qs.set('q', params.q)
    if (params?.specialtyId) qs.set('specialtyId', params.specialtyId)
    if (params?.visitType) qs.set('visitType', params.visitType)
    if (params?.state) qs.set('state', params.state)
    if (params?.city) qs.set('city', params.city)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const res = await fetch(`${API_URL}/api/public/doctors/search${suffix}`)
    if (!res.ok) return []
    const { doctors } = await res.json()
    return doctors as IndependentDoctor[]
  } catch {
    return []
  }
}

export async function getIndependentDoctorProfile(userId: string): Promise<IndependentDoctorProfile | null> {
  if (!API_URL) return null
  try {
    const res = await fetch(`${API_URL}/api/public/doctors/${userId}`)
    if (!res.ok) return null
    const { doctor } = await res.json()
    return doctor as IndependentDoctorProfile
  } catch {
    return null
  }
}

export async function createDirectAppointment(payload: {
  patientId:      string
  doctorUserId:   string
  date:           string
  startTime:      string
  type:           'virtual' | 'home_visit'
  reason:         string
  homeVisitAddress?: string
  dependentId?:   string
  paymentMethod?: string
}): Promise<BookingResult> {
  const bookingRef = bookingRefFor('DIR')

  const { data, error } = await supabase
    .from('appointments')
    .insert({
      patient_id:           payload.patientId,
      doctor_id:            null,
      hospital_id:          null,
      doctor_user_id:       payload.doctorUserId,
      clinic_id:            null,
      appointment_date:     payload.date,
      start_time:           payload.startTime,
      type:                 payload.type,
      reason:               payload.reason,
      home_visit_address:   payload.type === 'home_visit' ? (payload.homeVisitAddress ?? null) : null,
      dependent_id:         payload.dependentId ?? null,
      status:               'pending',
      approval_status:      'pending_review',
      booking_mode:         'direct',
      booking_ref:          bookingRef,
      refund_pct:           100,
      payment_method:       payload.paymentMethod ?? 'card',
    } as any)
    .select('id, booking_ref')
    .single()

  if (error) { console.warn('[createDirectAppointment]', error.message, error.code); return { ok: false, error: error.message } }
  return { ok: true, id: data.id, bookingRef: data.booking_ref, approvalStatus: 'pending_review' }
}

// ── Refer a patient to another hospital (doctor-only) ─────────────────────────
// Goes through the server -- not a raw table insert like the patient booking
// functions above -- because this writes an appointment at a hospital the
// caller doesn't belong to, which RLS wouldn't allow directly, and the server
// verifies the caller actually owns `appointmentId` before creating it. Identifying
// the patient by the appointment (not a patientId) is deliberate -- it's what lets a
// walk-in with no linked account (common here) be referred at all, and it doubles as
// the "original consultation" the server auto-completes if it's still in progress.
export async function createReferral(payload: {
  appointmentId:       string
  receivingHospitalId: string
  receivingDoctorId?:  string
  receivingClinicId?:  string
  date:                string
  startTime:           string
  type?:               'in-person' | 'virtual'
  reason?:             string
  referralReason:      string
  urgency?:            'routine' | 'urgent' | 'emergency'
  paymentMethod?:      string
  // Defaults true server-side if omitted. Explicit false lets a doctor send more
  // than one referral out of the same consult without each one ending it.
  completeOriginal?:   boolean
}): Promise<BookingResult> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  if (!jwt) return { ok: false, error: 'Not authenticated' }

  try {
    const res = await fetch(`${API_URL}/api/appointments/refer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify(payload),
    })
    const body = await res.json()
    if (!res.ok) return { ok: false, error: body?.error ?? 'Referral failed' }
    return { ok: true, id: body.id, bookingRef: body.bookingRef, approvalStatus: body.approvalStatus, originalCompleted: !!body.originalCompleted }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Referral failed' }
  }
}

// ── Cancel appointment (with refund policy) ───────────────────────────────────

export type SelfCheckInResult =
  | { ok: true; queuePosition: number | null; estimatedWait: number | null }
  | { ok: false; error: string; code?: 'SELF_CHECK_IN_OFF' | 'NO_HOSPITAL_LOCATION' | 'TOO_FAR' }

/**
 * Join the queue on arrival, from the patient's own phone.
 *
 * The hospital has to have turned this on, the booking has to be for today,
 * and the phone has to be at the hospital -- the server checks all three, and
 * the `code` on a refusal says which one failed so the screen can explain
 * rather than just going red.
 */
export async function selfCheckIn(
  appointmentId: string,
  coords: { lat: number; lng: number },
): Promise<SelfCheckInResult> {
  const headers = await authHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/self-check-in`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(coords),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not check you in', code: body?.code }
    return { ok: true, queuePosition: body?.queuePosition ?? null, estimatedWait: body?.estimatedWait ?? null }
  } catch {
    return { ok: false, error: 'Could not reach the hospital. Please see the front desk.' }
  }
}

/** What cancelling now would cost, without cancelling. */
export async function previewCancellation(id: string): Promise<{
  cancellable: boolean
  refundPct: number
  reason: string
  hoursNotice: number
  windowHours: number
} | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const jwt = session?.access_token
    if (!jwt) return null
    const res = await fetch(`${API_URL}/api/appointments/${id}/cancel`, {
      headers: { Authorization: `Bearer ${jwt}` },
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

/**
 * Cancel a booking, and let the server decide the refund.
 *
 * This used to be a direct client write that computed `refund_pct` from the
 * clock on the phone -- 100% with more than a day's notice, 50% otherwise --
 * and wrote the number into the row itself. Two things make that untenable now:
 * the number decides a real reversal of a real charge, and it was being decided
 * by the device asking for the money. Both the window and the refund now happen
 * in POST /api/appointments/[id]/cancel, against the server's clock.
 *
 * The policy also changed with it: a full refund with at least 24 hours'
 * notice, and nothing inside that window. There is no 50% any more.
 */
export async function cancelAppointment(
  id: string, reason: string, _appointmentDatetime?: string
): Promise<{ success: boolean; refundPct: number; refunded: boolean; message?: string; error?: string }> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const jwt = session?.access_token
    if (!jwt) return { success: false, refundPct: 0, refunded: false, error: 'Please sign in again' }

    const res = await fetch(`${API_URL}/api/appointments/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ reason }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      return {
        success: false, refundPct: 0, refunded: false,
        error: body?.error ?? 'Could not cancel this booking',
      }
    }

    const refund = body?.refund as { status?: string } | undefined
    return {
      success: true,
      refundPct: refund?.status === 'reversing' || refund?.status === 'credited' ? 100 : 0,
      refunded: !!body?.refunded,
      // Said in the words that match what actually happened: a card reversal
      // takes days and a wallet credit is instant, and telling a patient
      // "refunded" about the first one sends them straight to their banking app
      // to find nothing there.
      message:
        refund?.status === 'reversing'
          ? 'Your payment is being reversed to the card or account you paid with. Bank refunds usually take 5 to 10 working days.'
          : refund?.status === 'credited'
            ? 'The full amount is back in your Queue wallet and can be used now.'
            : refund?.status === 'not_due'
              ? 'No refund is due: a booking cancelled less than 24 hours before the appointment is not refundable.'
              : refund?.status === 'nothing_paid'
                ? undefined
                : refund?.status === 'already_refunded'
                  ? 'This booking was already refunded.'
                  : refund?.status === 'failed'
                    ? 'We could not complete the refund automatically. Please contact the hospital.'
                    : undefined,
    }
  } catch {
    return { success: false, refundPct: 0, refunded: false, error: 'Could not reach Queue. Please try again.' }
  }
}

// ── Doctor consult status (start/end) ─────────────────────────────────────────
// Goes through PATCH /api/appointments/[id] (start_consultation/end_consultation
// actions) rather than a direct client-side `.update()` -- there has never been
// an RLS UPDATE policy on `appointments` for doctors (only SELECT, see
// 20260811000002_rls_identity_and_scoping.sql and every migration before it), so
// a direct client write from a doctor silently updates zero rows: no error, but
// nothing actually changes, which is why Start never flipped to End and nothing
// else watching the appointment (patients, front desk) ever saw the status
// change either. The service-role route already implements the
// auto-end-stale-in_progress side effect (and also closes orphaned
// virtual_sessions, which the old client-side version didn't).

async function doctorAuthHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  return jwt ? { Authorization: `Bearer ${jwt}` } : null
}

export async function setConsultStatus(
  appointmentId: string,
  newStatus: 'in_progress' | 'completed',
): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }

  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: newStatus === 'in_progress' ? 'start_consultation' : 'end_consultation' }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Failed to update status' }
    return { error: null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

export interface ConsultVitals {
  weight_kg: number | null
  height_cm: number | null
  bp_systolic: number | null
  bp_diastolic: number | null
  blood_sugar: number | null
}

// Neither vitals nor doctor_notes/diagnosis can be written by a direct client
// update -- vitals_audit_log has no client INSERT policy at all, and
// appointments has no doctor UPDATE policy (see setConsultStatus above). Both
// go through service-role routes.
// vitals is nullable -- the server rejects a vitals write for an appointment
// that isn't checked_in/in_progress, and the consult screen still needs to
// let a doctor save clinical notes/diagnosis before that point without also
// firing a vitals request that's guaranteed to fail.
export async function saveConsultVitalsAndNotes(
  appointmentId: string,
  vitals: ConsultVitals | null,
  notes: { notes: string; diagnosis: string; investigations?: string; prescription?: string; treatmentPlan?: string },
): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }

  const notesReq = fetch(`${API_URL}/api/appointments/${appointmentId}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'update_consult_notes', ...notes }),
  })

  if (!vitals) {
    const notesRes = await notesReq
    if (notesRes.ok) return { error: null }
    const failed = await notesRes.json().catch(() => ({}))
    return { error: failed?.error ?? 'Please try again' }
  }

  const [vitalsRes, notesRes] = await Promise.all([
    fetch(`${API_URL}/api/appointments/${appointmentId}/vitals`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(vitals),
    }),
    notesReq,
  ])

  if (vitalsRes.ok && notesRes.ok) return { error: null }
  const failed = await (vitalsRes.ok ? notesRes : vitalsRes).json().catch(() => ({}))
  return { error: failed?.error ?? 'Please try again' }
}

// The one place a doctor shares structured documentation with a patient:
// diagnosis/investigations/treatment after a VIRTUAL consultation, hospital-
// linked or booked directly -- both go through the same route. All three
// fields are optional; a doctor can save with only one filled in, or "skip"
// entirely from the UI by never calling this at all.
export interface ConsultationPlan {
  diagnosis?: string
  investigations?: string
  treatmentPlan?: string
}

export async function saveConsultationPlan(
  appointmentId: string,
  plan: ConsultationPlan,
): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/plan`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(plan),
    })
    if (res.ok) return { error: null }
    const body = await res.json().catch(() => ({}))
    return { error: body?.error ?? 'Please try again' }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

// "Everything about myself" for the doctor's own Analytics screen -- unioned
// across every hospital the doctor is linked to plus their direct/independent
// bookings (see the route for why a single hospitalId/doctorId can't scope
// this). `type` narrows to one visit type; omit for every type combined.
export interface DoctorAnalyticsStats {
  total: number; completed: number; cancelled: number; noShow: number; open: number
  uniquePatients: number
  byType: { inPerson: number; virtual: number; homeVisit: number }
  avgWaitMinutes: number | null
  avgConsultMinutes: number | null
  rating: { avg: number | null; count: number }
  monthly: { month: string; count: number }[]
  /** Visits per day over the last 14 days of the selected range, zeros
   *  included. `date` is a local 'YYYY-MM-DD'. */
  daily: { date: string; count: number }[]
}

export async function getMyDoctorAnalytics(
  from: string, to: string, type?: 'in-person' | 'virtual' | 'home_visit',
  /** Narrow to one hospital link. Omitted aggregates every link plus direct bookings. */
  hospitalId?: string,
): Promise<{ ok: true; data: DoctorAnalyticsStats } | { ok: false; error: string }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const qs = new URLSearchParams({ from, to, ...(type ? { type } : {}), ...(hospitalId ? { hospitalId } : {}) })
    const res = await fetch(`${API_URL}/api/doctors/me/stats?${qs}`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Please try again' }
    return { ok: true, data: body as DoctorAnalyticsStats }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// Doctor books the patient's next visit at the same hospital/clinic --
// date only, no time slot to pick. Doctor-only: the server re-checks the
// caller is actually the treating doctor on `appointmentId`.
export type FollowUpResult =
  | { ok: true; id: string; bookingRef: string; date: string; startTime: string }
  | { ok: false; error: string }

export async function bookFollowUp(appointmentId: string, date: string): Promise<FollowUpResult> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/follow-up`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Please try again' }
    return { ok: true, id: body.id, bookingRef: body.bookingRef, date: body.date, startTime: body.startTime }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// Calls the patient's phone with a push notification naming the doctor -- not
// gated to being exactly "next". Front desk and the doctors app both call the
// same PATCH action; doctorAuthHeader works for any authenticated caller
// despite the name (front desk/patient sessions included), not doctors only.
export async function ringPatient(appointmentId: string): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ring' }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Failed to ring patient' }
    return { error: null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

// Moves a checked-in appointment to a new global queue position. Called by
// front desk (any direction, any of their hospital's checked-in patients) and
// by a patient on their own appointment (later-only -- the route enforces the
// direction, this helper is just the transport).
export async function moveAppointmentQueuePosition(appointmentId: string, newPosition: number): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/queue-position`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPosition }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Failed to move position' }
    return { error: null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

/**
 * Give a checked-in patient to a doctor.
 *
 * The PATCH action behind this has existed and been guarded since
 * 20260805000001 -- it checks the hospital, the clinic, is_active, the duty
 * status and which hospital the doctor currently has active -- and until now
 * the ONLY caller was the web dashboard. The hospital app, which is what a
 * front desk actually has in its hands, had no way to reach it: a walk-in with
 * no doctor sat in the "Arrived, no doctor yet" band, was counted in amber on
 * the stat strip and in the bottom bar, and there was nothing to press. The
 * 2026-11-30 handoff puts the button on the row, which is what this is for.
 *
 * Assignment is only legal at check-in -- the server rejects anything else -- so
 * callers must not offer it on a booking that has not arrived.
 */
export async function assignAppointmentDoctor(appointmentId: string, doctorId: string): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign_doctor', doctorId }),
    })
    const body = await res.json().catch(() => ({}))
    // The server's own message is passed through rather than flattened: every
    // rejection here is specific and actionable ("Doctor is on break or off
    // duty", "not currently active at this hospital"), and a front desk can do
    // something about each one. "Please try again" would waste that.
    if (!res.ok) return { error: body?.error ?? 'Could not assign that doctor' }
    return { error: null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

// A patient's own queue-position bounds -- current position and how far later
// they're allowed to move themselves within their own urgency tier.
export async function getQueuePositionBounds(appointmentId: string): Promise<
  {
    ok: true; currentPosition: number | null; minPosition: number; maxPosition: number
    queueTotal: number | null; estimatedWait: number | null; status: string
    /** People genuinely in front of this patient, and how many of those are emergencies. */
    aheadOfYou: number | null; emergenciesAhead: number | null
    /** The number the doctor is with right now, or null between patients. */
    nowServing: number | null
    /** When the server computed these -- the card marks itself stale past that. */
    asOf: string | null
  }
  | { ok: false; error: string }
> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/queue-position`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Failed to load queue position' }
    return {
      ok: true, currentPosition: body.currentPosition, minPosition: body.minPosition, maxPosition: body.maxPosition,
      queueTotal: body.queueTotal ?? null, estimatedWait: body.estimatedWait, status: body.status,
      aheadOfYou: body.aheadOfYou ?? null, emergenciesAhead: body.emergenciesAhead ?? null,
      nowServing: body.nowServing ?? null,
      asOf: body.asOf ?? null,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// Front desk recording vitals at check-in, not mid-consult -- same route the
// doctor's consult screen posts to (already authorises front_desk).
export async function recordVitals(appointmentId: string, vitals: ConsultVitals): Promise<{ error: string | null }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/appointments/${appointmentId}/vitals`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(vitals),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error ?? 'Failed to record vitals' }
    return { error: null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

// ── Reschedule appointment (within 48-hr no-show window) ─────────────────────

export async function rescheduleAppointment(payload: {
  originalId:   string
  patientId:    string
  hospitalId:   string
  doctorId?:    string
  date:         string
  startTime:    string
  reason:       string
  type?:        'in-person' | 'virtual'
  clinicId?:    string
  approvalMode?:  string
  paymentMethod?: string
}): Promise<BookingResult> {
  const bookingRef     = bookingRefFor('RSC')
  const approvalStatus = payload.approvalMode === 'manual' ? 'pending_approval' : 'auto_approved'

  const { data, error } = await supabase
    .from('appointments')
    .insert({
      patient_id:        payload.patientId,
      doctor_id:         payload.doctorId ?? null,
      hospital_id:       payload.hospitalId,
      clinic_id:         payload.clinicId ?? null,
      appointment_date:  payload.date,
      start_time:        payload.startTime,
      type:              payload.type ?? 'in-person',
      reason:            payload.reason,
      status:            'pending',
      approval_status:   approvalStatus,
      booking_mode:      'hospital',
      booking_ref:       bookingRef,
      rescheduled_from:  payload.originalId,
      refund_pct:        100,
      payment_method:    payload.paymentMethod ?? 'card',
    })
    .select('id, booking_ref')
    .single()
  if (error || !data) {
    console.warn('[rescheduleAppointment] insert failed:', error?.message)
    return { ok: false, error: error?.message ?? 'Insert failed' }
  }

  // Close out the original booking so the patient isn't left holding two active appointments
  // for the same visit — the new row links back to it via rescheduled_from. Scoped to
  // pending/confirmed only, matching the "appointments_patient_update" RLS policy this
  // write relies on (a patient can no longer modify an appointment once checked in — see
  // 20260922000001_fix_patient_appointment_update_rls.sql) — a reschedule can still happen
  // from a 'no_show' original (the day-after prompt), which is correctly excluded here
  // since it's already terminal; there's nothing to close, so it's left as-is.
  const { error: closeErr } = await supabase
    .from('appointments')
    .update({
      status: 'cancelled',
      cancellation_reason: `Rescheduled to ${payload.date} (${bookingRef})`,
      cancelled_at: new Date().toISOString(),
    })
    .eq('id', payload.originalId)
    .in('status', ['pending', 'confirmed'])
  if (closeErr) console.warn('[rescheduleAppointment] failed to close original booking:', closeErr.message)

  return { ok: true, id: data.id, bookingRef: data.booking_ref, approvalStatus }
}

// ── Notifications ─────────────────────────────────────────────────────────────

export async function getNotifications(userId: string) {
  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  return data ?? []
}

export async function markNotificationRead(id: string) {
  await supabase.from('notifications').update({ is_read: true }).eq('id', id)
}

export async function markAllNotificationsRead(userId: string) {
  await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId)
}

// ── Push token ───────────────────────────────────────────────────────────────

export async function savePushToken(userId: string, token: string): Promise<void> {
  // Throws on failure rather than swallowing it. Production has zero push
  // tokens across all users; a write that fails quietly is indistinguishable
  // from one that never ran, and the caller logs what happened.
  const { error } = await supabase
    .from('users')
    .update({ push_token: token } as never)
    .eq('id', userId)
  if (error) throw new Error(`saving push token failed: ${error.message}`)
}

// ── User profile ─────────────────────────────────────────────────────────────

export async function updateUserProfile(
  userId: string,
  data: Partial<{ full_name: string; phone: string; gender: string; date_of_birth: string; blood_group: string; city: string; state: string; address: string }>
) {
  const { error } = await supabase.from('users').update(data).eq('id', userId)
  return !error
}

// ── Medical history ──────────────────────────────────────────────────────────
// Synced to the backend (not local-only) so the treating doctor can see it via
// the hospital dashboard's "View Patient" chart.

export interface MedicalHistory {
  conditions: string[]
  allergies: string[]
  medications: string
  surgeries: string
  familyHistory: string
  otherConditions: string
  otherAllergies: string
}

const EMPTY_MEDICAL_HISTORY: MedicalHistory = { conditions: [], allergies: [], medications: '', surgeries: '', familyHistory: '', otherConditions: '', otherAllergies: '' }

// A failed fetch and "no history recorded" used to both surface as
// EMPTY_MEDICAL_HISTORY -- indistinguishable to the doctor viewing this
// chart, but a blank allergy list read as "no known allergies" is a
// clinically meaningful difference from "we don't know, the load failed."
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export async function getMedicalHistory(patientId: string): Promise<Result<MedicalHistory>> {
  const { data, error } = await supabase
    .from('patient_medical_history')
    .select('conditions, allergies, medications, surgeries, family_history, other_conditions, other_allergies')
    .eq('patient_id', patientId)
    .maybeSingle()
  if (error) { console.warn('getMedicalHistory error:', error.message); return { ok: false, error: error.message } }
  if (!data) return { ok: true, data: EMPTY_MEDICAL_HISTORY }
  return {
    ok: true,
    data: {
      conditions: (data as any).conditions ?? [],
      allergies: (data as any).allergies ?? [],
      medications: (data as any).medications ?? '',
      surgeries: (data as any).surgeries ?? '',
      familyHistory: (data as any).family_history ?? '',
      otherConditions: (data as any).other_conditions ?? '',
      otherAllergies: (data as any).other_allergies ?? '',
    },
  }
}

export async function updateMedicalHistory(patientId: string, notes: MedicalHistory): Promise<Result<void>> {
  const { error } = await supabase.from('patient_medical_history').upsert({
    patient_id: patientId,
    conditions: notes.conditions,
    allergies: notes.allergies,
    medications: notes.medications || null,
    surgeries: notes.surgeries || null,
    family_history: notes.familyHistory || null,
    other_conditions: notes.otherConditions || null,
    other_allergies: notes.otherAllergies || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'patient_id' })
  if (error) { console.warn('updateMedicalHistory error:', error.message); return { ok: false, error: error.message } }
  return { ok: true, data: undefined }
}

export async function deleteAccount(apiUrl: string, jwt: string): Promise<boolean> {
  try {
    const res = await fetch(`${apiUrl}/api/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${jwt}` },
    })
    return res.ok
  } catch {
    return false
  }
}

// ── Dependents (real-account linking) ───────────────────────────────────────
// Replaces the old profile-only `dependents` table (name/DOB/relationship blob,
// no login) -- a dependent is now a real, independently-registered account
// linked by its own short Patient ID, so it can eventually stand on its own
// (self-unlink at 18+) and its medical history is genuinely its own. Historical
// old-style dependents/appointments are untouched, just no longer creatable.
// All writes go through these service-role-backed routes, same trust model as
// doctor-hospital linking -- looking someone else's account up by code can't be
// done under the caller's own RLS.

async function dependentsAuthHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  return jwt ? { Authorization: `Bearer ${jwt}` } : null
}

export interface LinkedDependent {
  linkId: string
  relationship: string
  dependent: { id: string; full_name: string; date_of_birth: string | null; gender: string | null }
}
export interface ManagedByCaretaker {
  linkId: string
  relationship: string
  caretaker: { id: string; full_name: string }
}

// Every call here is wrapped in try/catch and always resolves (never rejects) --
// a caller that awaits one of these inside a load()-then-setLoading(false)
// sequence must never get stuck mid-await on a network failure. Confirmed live:
// before this, a CORS misconfiguration on the server made fetch() reject with
// "Failed to fetch", which propagated straight out of an un-caught
// getLinkedDependents() and left the Dependents screen spinning forever since
// setLoading(false) was never reached.
export async function getLinkedDependents(): Promise<{ managing: LinkedDependent[]; managedBy: ManagedByCaretaker | null }> {
  try {
    const headers = await dependentsAuthHeader()
    if (!headers) return { managing: [], managedBy: null }
    const res = await fetch(`${API_URL}/api/dependents/linked`, { headers })
    if (!res.ok) return { managing: [], managedBy: null }
    return await res.json()
  } catch (e) {
    console.warn('[getLinkedDependents]', e instanceof Error ? e.message : e)
    return { managing: [], managedBy: null }
  }
}

// direction 'caretaker' (default): the caller is looking up/linking a DEPENDENT
// by the dependent's own code (the original "Link by ID" flow). direction
// 'dependent': the caller IS the dependent, looking up/linking a CARETAKER by
// the caretaker's code (used at signup and by "Add a caretaker" in Dependents).
export async function lookupPatientByCode(code: string, direction: 'caretaker' | 'dependent' = 'caretaker'): Promise<
  { ok: true; fullName: string; dateOfBirth: string | null; alreadyLinked: boolean } | { ok: false; error: string }
> {
  try {
    const headers = await dependentsAuthHeader()
    if (!headers) return { ok: false, error: 'Not authenticated' }
    const res = await fetch(`${API_URL}/api/dependents/link?code=${encodeURIComponent(code.trim())}&as=${direction}`, { headers })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not find that Patient ID' }
    return { ok: true, fullName: body.fullName, dateOfBirth: body.dateOfBirth ?? null, alreadyLinked: !!body.alreadyLinked }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function linkDependent(code: string, relationship: string, direction: 'caretaker' | 'dependent' = 'caretaker'): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const headers = await dependentsAuthHeader()
    if (!headers) return { ok: false, error: 'Not authenticated' }
    const res = await fetch(`${API_URL}/api/dependents/link`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim(), relationship, as: direction }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not link that account' }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function unlinkDependent(linkId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const headers = await dependentsAuthHeader()
    if (!headers) return { ok: false, error: 'Not authenticated' }
    const res = await fetch(`${API_URL}/api/dependents/unlink`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not unlink' }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// Mints a magic-link token that lets this device sign in as the given dependent's
// own account -- authorized server-side by an active dependent_links row for the
// caller. See AuthContext.switchToDependent for how the token gets redeemed.
export async function requestDependentSwitchToken(dependentId: string): Promise<
  { ok: true; tokenHash: string; fullName: string } | { ok: false; error: string }
> {
  try {
    const headers = await dependentsAuthHeader()
    if (!headers) return { ok: false, error: 'Not authenticated' }
    const res = await fetch(`${API_URL}/api/dependents/switch`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dependentId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not switch to that account' }
    return { ok: true, tokenHash: body.tokenHash, fullName: body.fullName }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// ── Medical history ───────────────────────────────────────────────────────────

export async function getCompletedAppointments(patientId: string) {
  const { data } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .eq('patient_id', patientId)
    .eq('status', 'completed')
    .order('appointment_date', { ascending: false })
  return (data as any[]) ?? []
}

// ── Notifications ─────────────────────────────────────────────────────────────

export async function addNotification(payload: {
  userId:  string
  type:    string
  title:   string
  body:    string
  data?:   Record<string, unknown>
}) {
  // The signed-in client, not publicDb: RLS only lets a user write to their own
  // inbox (20261013000008), and the anon key has no identity to check.
  await supabase.from('notifications').insert({
    user_id:  payload.userId,
    type:     payload.type,
    title:    payload.title,
    body:     payload.body,
    data:     payload.data ?? null,
    is_read:  false,
    sent_via: ['in_app'],
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Doctor-facing endpoints, migrated from the standalone doctors/ app when it was
// folded into this one. These existed only there, which is why the doctor screens
// could not simply be dropped in: mobile/lib/api.ts is the larger file overall but
// had never carried the doctor profile, qualification-document or stats calls.
// ─────────────────────────────────────────────────────────────────────────────

export interface DoctorProfileSettings {
  title:                     string | null
  specialty_id:              string | null
  level:                     string | null
  bio:                       string | null
  qualification:             string | null
  years_experience:          number | null
  virtual_fee:                number | null
  home_visit_fee:             number | null
  accepts_direct_virtual:     boolean
  accepts_direct_home_visit:  boolean
  show_phone_to_patients:     boolean
  // Optional: the pause switch ships with 20260914000001_doctor_display_status.sql
  // and GET/PATCH /api/doctors/profile, but the v3.1 settings screen does not
  // surface it yet, so callers that build this object by hand may omit it.
  is_paused?:                 boolean
}

async function authHeader(): Promise<Record<string, string> | null> {
  const { data: { session } } = await supabase.auth.getSession()
  const jwt = session?.access_token
  if (!jwt) return null
  return { Authorization: `Bearer ${jwt}` }
}

export interface DoctorStats {
  avgConsultSecs: number | null
  avgRatingOutOf10: number | null
  reviewCount: number
  total: number
  completed: number
}

// Hospital-affiliated doctors only -- GET /api/doctors/me requires caller.doctorId,
// which is null for a doctor with no hospital link at all (see requireRole/CallerInfo).

export interface QualificationDocument { id: string; title: string; uploadedAt: string; url: string | null }

export async function deleteQualificationDocument(id: string): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/doctors/qualifications/${id}`, { method: 'DELETE', headers })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Delete failed' }
  return null
}

// ── Direct-booking appointment review (doctor-side) ───────────────────────────

export async function getDoctorProfileSettings(): Promise<DoctorProfileSettings | null> {
  const headers = await authHeader()
  if (!headers) return null
  const res = await fetch(`${API_URL}/api/doctors/profile`, { headers })
  if (!res.ok) return null
  const { profile } = await res.json()
  return profile
}

// Hospital-affiliated doctors only -- GET /api/doctors/me requires caller.doctorId,
// which is null for a doctor with no hospital link at all (see requireRole/CallerInfo).
export async function getMyDoctorStats(): Promise<DoctorStats | null> {
  const headers = await authHeader()
  if (!headers) return null
  const res = await fetch(`${API_URL}/api/doctors/me`, { headers })
  if (!res.ok) return null
  return (await res.json()) as DoctorStats
}

export interface DoctorClinicOption { clinicId: string; clinicName: string }

// The caller's own assigned-clinics pool at their currently-active hospital,
// plus which one is active -- drives DoctorHospitalsScreen's clinic
// switcher. See doctor_clinics (20260903000001).
export async function getMyDoctorClinics(): Promise<{ activeClinicId: string | null; clinics: DoctorClinicOption[] } | null> {
  const headers = await authHeader()
  if (!headers) return null
  const res = await fetch(`${API_URL}/api/doctors/me/clinics`, { headers })
  if (!res.ok) return null
  return await res.json()
}

// Self-service "Set Active" -- the doctor's own equivalent of a hospital
// staff/admin's "Set Active" action in the clinic's doctor list. Doctor must
// already be assigned to clinicId.
export async function switchMyActiveClinic(clinicId: string): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/doctors/me/clinic`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ clinicId }),
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Could not switch clinic' }
  return null
}

export async function getQualificationDocuments(): Promise<QualificationDocument[]> {
  const headers = await authHeader()
  if (!headers) return []
  const res = await fetch(`${API_URL}/api/doctors/qualifications`, { headers })
  if (!res.ok) return []
  const { documents } = await res.json()
  return documents
}

export async function reviewDirectAppointment(
  appointmentId: string,
  action: { action: 'approve' } | { action: 'reject'; reason: string } | { action: 'start' }
    | { action: 'complete'; diagnosis?: string; doctorNotes?: string } | { action: 'cancel'; reason: string }
    | { action: 'reschedule'; date: string; startTime: string; reason?: string },
): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/appointments/direct/${appointmentId}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Action failed' }
  return null
}

// Staff (front desk/hospital admin/clinic admin) or the treating doctor moving
// a hospital-linked appointment's date/time before the patient has checked
// in. Called from 3 screens (StaffAppointmentsScreen, SpecialistQueueScreen's
// Upcoming tab, and the web dashboard's appointments page) -- shared here so
// all three hit the exact same contract.
/**
 * The receiving doctor's answer to a referral addressed to them by name.
 *
 * approve/reject on PATCH /api/appointments/[id] are hospital-staff actions;
 * the one exception the route makes is a referral that names this doctor and
 * is still awaiting a decision. Anything else comes back 403, which is the
 * correct answer rather than something to work around here.
 */
export async function decideReferral(
  appointmentId: string,
  decision: { action: 'approve' } | { action: 'reject'; note: string },
): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/appointments/${appointmentId}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(decision),
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'That did not work' }
  return null
}

export async function rescheduleHospitalAppointment(
  appointmentId: string,
  payload: { date: string; startTime: string; reason?: string },
): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/appointments/${appointmentId}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reschedule', ...payload }),
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Reschedule failed' }
  return null
}

export async function updateDoctorProfileSettings(fields: Partial<DoctorProfileSettings>): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  const res = await fetch(`${API_URL}/api/doctors/profile`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Failed to save settings' }
  return null
}

export async function uploadQualificationDocument(
  title: string, uri: string, name: string, mimeType: string,
): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'

  const form = new FormData()
  form.append('title', title)
  // React Native's fetch/FormData accepts this { uri, name, type } shape directly
  // for a file picked via expo-document-picker/expo-image-picker -- it is not a
  // real web File object, but RN's FormData polyfill knows how to serialize it.
  form.append('file', { uri, name, type: mimeType } as any)

  const res = await fetch(`${API_URL}/api/doctors/qualifications`, {
    method: 'POST',
    headers, // no Content-Type -- fetch sets the multipart boundary itself
    body: form,
  })
  if (!res.ok) { const body = await res.json().catch(() => ({})); return body?.error ?? 'Upload failed' }
  return null
}

// ── Doctor availability (v3.1 doctor Today: On duty / Break / Off) ────────────
export type DoctorAvailability = 'on_duty' | 'on_break' | 'off_duty'

/** Hospital-affiliated doctors only (PATCH /api/doctors/me needs caller.doctorId). */
export async function setMyAvailability(status: DoctorAvailability): Promise<string | null> {
  const headers = await authHeader()
  if (!headers) return 'Not authenticated'
  try {
    const res = await fetch(`${API_URL}/api/doctors/me`, {
      method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ availability_status: status }),
    })
    if (!res.ok) { const b = await res.json().catch(() => ({})); return b?.error ?? 'Could not update availability' }
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'Network error'
  }
}

// ── Pre-registration verification ───────────────────────────────────────────
//
// Registration for new patients goes through the server (POST /api/auth/register)
// rather than supabase.auth.signUp(). That is the only way the code check can
// actually gate it: signUp runs with the anon key, so anything the app verifies
// first can be skipped by calling Supabase directly.

export type VerifyChannel = 'email' | 'sms'

export async function requestVerificationCode(
  destination: string, channel: VerifyChannel,
): Promise<{ ok: true; destination: string; expiresInMinutes: number } | { ok: false; error: string; notConfigured?: boolean }> {
  try {
    const res = await fetch(`${API_URL}/api/auth/verify/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination, channel }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      return { ok: false, error: body?.error ?? 'Could not send a code.', notConfigured: body?.code === 'CHANNEL_NOT_CONFIGURED' }
    }
    return { ok: true, destination: body.destination, expiresInMinutes: body.expiresInMinutes }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function confirmVerificationCode(
  destination: string, channel: VerifyChannel, code: string,
): Promise<{ ok: true; claimToken: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_URL}/api/auth/verify/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination, channel, code }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not verify that code.' }
    return { ok: true, claimToken: body.claimToken }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function registerVerified(payload: {
  claimToken: string
  email: string
  password: string
  fullName: string
  phone?: string
  dateOfBirth?: string
  registeredVia?: string
}): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return body?.error ?? 'Could not create the account.'
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'Network error'
  }
}

// ── Care plans (doctor-authored) ─────────────────────────────────────────────
//
// Written by the treating doctor during a consultation, hospital-linked or
// independent alike. The server resolves the doctor and hospital from the
// caller, so neither is sent from here: a client that could name them could
// file a plan under another doctor or hospital.

export type CarePlanCadence = 'daily' | 'weekly' | 'monthly' | 'once'

export interface NewCarePlanTask {
  title: string
  /** Which period the count is against; 'once' is a dated one-off. */
  cadence: CarePlanCadence
  /** Required when cadence is 'once'. */
  dueOn?: string
  /**
   * How many times within one period -- 3 with 'daily' is three times a day,
   * 2 with 'weekly' is twice a week. The doctor says how often; the patient
   * picks the clock times, and the day within the period, in the app.
   */
  timesPerPeriod?: number
  /**
   * How many weeks this task runs for, counted from the plan's start. Omitted
   * or null means it runs as long as the plan does -- which is what every task
   * did before tasks could end on their own.
   */
  durationWeeks?: number | null
}

export async function createCarePlan(input: {
  patientId: string
  title: string
  condition?: string
  notes?: string
  startsOn?: string
  endsOn?: string
  nextCheckIn?: string
  tasks: NewCarePlanTask[]
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/care-plans`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error ?? 'Could not create the plan.' }
    return { ok: true, id: body.id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

// ── Locum board ──────────────────────────────────────────────────────────────
//
// A doctor advertises a shift at a hospital they are attached to; doctors in
// that state accept it or counter with their own rate. Rates, the state and the
// responder ranking are all decided server-side -- see /api/locum/*.

export interface LocumJob {
  id: string
  employment_type: 'locum' | 'full_time'
  state: string
  lga: string | null
  starts_on: string
  start_time: string | null
  end_time: string | null
  rate_per_hour: number
  hours: number | null
  total_amount: number | null
  /** When an unfilled post stops being offered. Generated in the database. */
  expires_at: string | null
  notes: string | null
  status: 'open' | 'filled' | 'cancelled' | 'expired'
  created_at: string
  posted_by: string
  hospital: { id: string; name: string; city: string | null } | null
  specialty: { id: string; name: string } | null
  poster?: { full_name: string | null } | null
  /** feed only */
  myResponse?: boolean
  /** mine only */
  responseCount?: number
  selectedCount?: number
}

export interface LocumResponse {
  id: string
  kind: 'accept' | 'counter'
  counterRate: number | null
  effectiveRate: number
  message: string | null
  selectedAt: string | null
  createdAt: string
  doctorUserId: string
  fullName: string
  avatarUrl: string | null
  /** Released only once the poster has selected this doctor. */
  phone: string | null
}

export async function getLocumJobs(scope: 'feed' | 'mine' = 'feed'): Promise<{
  jobs: LocumJob[]; states: string[]; reason?: string
}> {
  const headers = await doctorAuthHeader()
  if (!headers) return { jobs: [], states: [] }
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs?scope=${scope}`, { headers })
    if (!res.ok) return { jobs: [], states: [] }
    const b = await res.json()
    return { jobs: b.jobs ?? [], states: b.states ?? [], reason: b.reason }
  } catch {
    return { jobs: [], states: [] }
  }
}

export async function getLocumJob(id: string): Promise<
  | { ok: true; job: LocumJob; isPoster: boolean; responses?: LocumResponse[]; myResponse?: LocumResponse | null }
  | { ok: false; error: string }
> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs/${id}`, { headers })
    const b = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: b?.error ?? 'Could not load the post.' }
    return { ok: true, job: b.job, isPoster: b.isPoster, responses: b.responses, myResponse: b.myResponse }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function postLocumJob(input: {
  hospitalId: string
  employmentType: 'locum' | 'full_time'
  lga?: string
  startsOn: string
  startTime?: string
  endTime?: string
  ratePerHour: number
  specialtyId?: string
  notes?: string
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const headers = await doctorAuthHeader()
  if (!headers) return { ok: false, error: 'Not authenticated' }
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const b = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: b?.error ?? 'Could not post the job.' }
    return { ok: true, id: b.id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export async function respondToLocum(
  jobId: string,
  input: { kind: 'accept' | 'counter'; counterRate?: number; message?: string },
): Promise<string | null> {
  const headers = await doctorAuthHeader()
  if (!headers) return 'Not authenticated'
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs/${jobId}/respond`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (res.ok) return null
    const b = await res.json().catch(() => ({}))
    return b?.error ?? 'Could not save your response.'
  } catch (e) {
    return e instanceof Error ? e.message : 'Network error'
  }
}

export async function selectLocumDoctor(jobId: string, responseId: string): Promise<string | null> {
  const headers = await doctorAuthHeader()
  if (!headers) return 'Not authenticated'
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs/${jobId}/select`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ responseId }),
    })
    if (res.ok) return null
    const b = await res.json().catch(() => ({}))
    return b?.error ?? 'Could not select that doctor.'
  } catch (e) {
    return e instanceof Error ? e.message : 'Network error'
  }
}

export async function cancelLocumJob(jobId: string): Promise<string | null> {
  const headers = await doctorAuthHeader()
  if (!headers) return 'Not authenticated'
  try {
    const res = await fetch(`${API_URL}/api/locum/jobs/${jobId}`, {
      method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel' }),
    })
    if (res.ok) return null
    const b = await res.json().catch(() => ({}))
    return b?.error ?? 'Could not cancel the post.'
  } catch (e) {
    return e instanceof Error ? e.message : 'Network error'
  }
}
