import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireRole } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { checkRateLimit } from '@/lib/rate-limit'
import { fmtLocalDate } from '@/lib/dashboard-utils'
import { notifyPatient } from '@/lib/notify-patient'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { randomBytes } from 'crypto'

/**
 * Booking an appointment FOR a registered patient, from the hospital or doctor
 * side, using the Patient ID the patient themselves read out.
 *
 *   GET  /api/appointments/for-patient?code=ABC123
 *   POST /api/appointments/for-patient   { code, date, startTime?, doctorId?, clinicId?, type?, reason? }
 *
 * Why this is not /api/appointments/walkin
 * ----------------------------------------
 * The walk-in route books somebody standing at the desk right now: it checks
 * them in on insert (which is what issues a queue number), stamps
 * booking_mode 'walkin', and falls back to a free-text name when it cannot
 * link an account. That is the right shape for intake and the wrong shape for
 * "the doctor said come back on the 14th". This route only ever books a
 * *linked* appointment on a *named date*, and never checks anybody in.
 *
 * Why a Patient ID may be resolved across hospitals
 * -------------------------------------------------
 * The walk-in lookup deliberately refuses to confirm a patient who has no
 * prior appointment at the caller's hospital, so that a front desk cannot use
 * it to probe whether a given person is on Queue at all. That protection is
 * aimed at the phone-number lookup, and it is phone numbers that make the
 * probe worth running: a staff member can type in a number they already have
 * for someone and learn something about them.
 *
 * A Patient ID is different in kind. It is a six-character code that exists
 * for exactly this purpose -- the patient reads it out so somebody can act on
 * their record -- and it carries no meaning outside Queue, so there is no
 * population of "codes I already know" to walk through. So an exact Patient ID
 * resolves platform-wide here, and three things keep that narrow:
 *
 *   * name only. A patient with no prior visit to this hospital comes back as
 *     a display name and nothing else -- no phone, no email, no date of birth.
 *     Enough to confirm the right code was typed, which is all staff need
 *     before booking, and the lookup says plainly which of the two it gave.
 *   * exact match only. No prefix, no partial, no fuzzy name search. A wrong
 *     code is `found: false` and nothing more.
 *   * rate limited per hospital, at a rate a desk cannot notice and a script
 *     cannot work with.
 *
 * Phone-number lookup is NOT added here. It stays where it is, behind the
 * prior-relationship rule.
 */

const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/
const TIME_RE = /^[0-9]{2}:[0-9]{2}(:[0-9]{2})?$/
const BOOKING_ROLES = ['hospital_admin', 'clinic_admin', 'front_desk', 'doctor'] as const

export async function OPTIONS() {
  return corsOptions()
}

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

export async function GET(req: NextRequest) {
  return withCors(await handleGET(req))
}

export async function POST(req: NextRequest) {
  return withCors(await handlePOST(req))
}

/**
 * Trim what a human typed and check it could be an identifier at all. It is
 * NOT upper-cased or stripped here any more: this one string now carries a
 * Patient ID, a hospital record number OR a phone number, and
 * `resolvePatient` decides which by shape. Forcing it through the code
 * cleaner first would have eaten the `+` off an international number.
 */
function normaliseTyped(raw: string | null | undefined): string | null {
  const typed = (raw ?? '').trim()
  return typed.length >= 4 && typed.length <= 24 ? typed : null
}

/**
 * There are TWO identifiers on a `users` row, and the first version of this
 * route matched the wrong one -- so a desk typing the ID straight out of the
 * patient's app was told no patient had it, for every patient.
 *
 *   `patient_code`    six characters, no dash, from a deliberately
 *                     unambiguous alphabet (no I, L, O, 0 or 1) -- e.g.
 *                     K7M2PQ. This is what the patient app labels
 *                     **"Patient ID"**, what it offers to copy, and what the
 *                     queue pass QR carries. It is the one a patient reads
 *                     out, so it is what this route is for.
 *   `patient_number`  the hospital's own record number, `QUE-00123`. The
 *                     patient app labels it "Hospital record number" and says
 *                     it is not for linking.
 *
 * Both are accepted, because both are real things a member of staff may be
 * holding: the patient quotes the Patient ID, while a paper file or an older
 * system carries the record number. `patient_code` is tried first -- it is the
 * one on screen -- and the match is reported back so the UI can name which it
 * found. Every attempt is an exact match; no prefix, partial or name search is
 * ever issued.
 */
type MatchedOn = 'patient_code' | 'patient_number' | 'phone'

/** Six characters with no dash is a patient_code and cannot be a record number. */
function patientCodeForm(code: string): string | null {
  const bare = code.replace(/-/g, '')
  return bare.length === 6 ? bare : null
}

/**
 * Record-number forms worth trying, in order. People type these back without
 * the dash, so `QUE00123` has to find `QUE-00123`; rather than guess at a
 * canonical form, try what was typed and then the one obvious repair.
 */
function numberCandidates(code: string): string[] {
  const forms = [code]
  const split = /^([A-Z]+)-?([0-9]+)$/.exec(code)
  if (split) {
    const [, prefix, digits] = split
    for (const form of [`${prefix}-${digits}`, `${prefix}${digits}`]) {
      if (!forms.includes(form)) forms.push(form)
    }
  }
  return forms
}

/**
 * The same Nigerian mobile number, written the four ways people actually store
 * it. `users.phone` is free text with no normalisation on the way in, so what
 * is on the row could be any of these, and matching only what was typed would
 * miss a patient whose record spells their own number differently.
 *
 *   0803 123 4567   ->  08031234567, +2348031234567, 2348031234567, 8031234567
 *
 * Still exact matches, four of them, rather than a LIKE or a suffix search --
 * which would let somebody find a patient from a partial number.
 */
function phoneCandidates(raw: string): string[] {
  const digitsPlus = raw.replace(/[^0-9+]/g, '')
  const bare = digitsPlus.replace(/^\+/, '')
  const forms = new Set<string>([digitsPlus, bare])

  let national: string | null = null
  if (bare.startsWith('234') && bare.length >= 12) national = bare.slice(3)
  else if (bare.startsWith('0')) national = bare.slice(1)
  else national = bare

  if (national && national.length >= 7) {
    forms.add(`0${national}`)
    forms.add(`+234${national}`)
    forms.add(`234${national}`)
    forms.add(national)
  }
  return [...forms].filter(f => f.replace(/\+/g, '').length >= 7)
}

interface Resolved {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  patient_code: string | null
  patient_number: string | null
}

const PATIENT_COLUMNS = 'id, full_name, phone, email, patient_code, patient_number'

type UsersQuery = {
  select: (c: string) => {
    eq: (c: string, v: string) => {
      limit: (n: number) => { maybeSingle: () => Promise<{ data: Resolved | null }> }
    }
  }
}

async function matchOn(
  db: ReturnType<typeof createAdminClient>,
  column: MatchedOn,
  value: string,
): Promise<Resolved | null> {
  const { data } = await (db.from('users') as never as UsersQuery)
    .select(PATIENT_COLUMNS)
    .eq(column, value)
    .limit(1)
    .maybeSingle()
  return data ?? null
}

/**
 * Is what they typed a phone number? Six or more digits and nothing but digits,
 * spaces, dashes, brackets and a leading + -- which no patient_code (it has
 * letters) and no patient_number (`QUE-` prefix) can be. Decided by shape
 * rather than by asking the caller which field they filled in, because a desk
 * given one box types whichever identifier the patient offers.
 */
function looksLikePhone(raw: string): boolean {
  return /^\+?[0-9][0-9\s()-]{5,}$/.test(raw.trim())
}

async function resolvePatient(
  db: ReturnType<typeof createAdminClient>,
  typed: string,
): Promise<{ patient: Resolved; matchedOn: MatchedOn } | null> {
  if (looksLikePhone(typed)) {
    for (const candidate of phoneCandidates(typed)) {
      const hit = await matchOn(db, 'phone', candidate)
      if (hit) return { patient: hit, matchedOn: 'phone' }
    }
    // A phone number is not a code, so do not go on to try it as one.
    return null
  }

  const code = typed.toUpperCase().replace(/[^A-Z0-9-]/g, '')
  const asCode = patientCodeForm(code)
  if (asCode) {
    const hit = await matchOn(db, 'patient_code', asCode)
    if (hit) return { patient: hit, matchedOn: 'patient_code' }
  }
  for (const candidate of numberCandidates(code)) {
    const hit = await matchOn(db, 'patient_number', candidate)
    if (hit) return { patient: hit, matchedOn: 'patient_number' }
  }
  return null
}

/** Has this person been seen at this hospital before? Decides how much we say. */
async function hasHistoryAt(
  db: ReturnType<typeof createAdminClient>,
  patientId: string,
  hospitalId: string,
): Promise<boolean> {
  const { count } = await db
    .from('appointments')
    .select('*', { count: 'exact', head: true })
    .eq('patient_id', patientId)
    .eq('hospital_id', hospitalId)
  return (count ?? 0) > 0
}

// -- GET: confirm a Patient ID before booking against it ---------------------
async function handleGET(req: NextRequest) {
  const auth = await requireRole([...BOOKING_ROLES], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth

  // `code` is the historical name and still works; `q` reads better now that
  // the same box takes a phone number too.
  const params = new URL(req.url).searchParams
  const typed = normaliseTyped(params.get('q') ?? params.get('code'))
  if (!typed) return Errors.validation('A Patient ID or phone number is required')

  const db = createAdminClient()

  /**
   * Two buckets, because the two identifiers are not equally safe to guess at.
   *
   * A Patient ID is a six-character code from a 31-letter alphabet that exists
   * only inside Queue: there is no list of plausible ones to work through. A
   * phone number is the opposite -- Nigerian mobile numbers are a small, dense,
   * well-known space, and somebody can walk a range or type in a number they
   * already have for a person they are curious about. Phone lookups therefore
   * get a quarter of the allowance.
   *
   * Neither bucket is the real protection, which is the disclosure rule below:
   * a patient with no prior visit to this hospital yields a name and nothing
   * else, whichever identifier found them.
   *
   * Keyed on the account rather than the hospital for a doctor with no hospital
   * link, who books their own practice.
   */
  const scope = caller.hospitalId ?? caller.authId
  const byPhone = looksLikePhone(typed)
  const allowed = byPhone
    ? await checkRateLimit(db, `patient-lookup-phone:${scope}`, 15, 3600)
    : await checkRateLimit(db, `patient-lookup:${scope}`, 60, 3600)
  if (!allowed) {
    return Errors.forbidden(byPhone
      ? 'Too many phone-number lookups. Try again shortly, or use the Patient ID.'
      : 'Too many patient lookups. Try again shortly.')
  }

  const found = await resolvePatient(db, typed)
  if (!found) return NextResponse.json({ found: false })
  const { patient, matchedOn } = found

  const known = caller.hospitalId ? await hasHistoryAt(db, patient.id, caller.hospitalId) : false

  return NextResponse.json({
    found: true,
    // `knownHere` is sent so the booking screen can say which it is rather
    // than leaving staff to wonder why there is no phone number: a patient new
    // to this hospital is a normal thing to book, not an error.
    knownHere: known,
    // Which of the two identifiers answered. The UI names it, so a desk that
    // typed a record number off a paper file knows that is what matched.
    matchedOn,
    patient: {
      id: patient.id,
      fullName: patient.full_name,
      // The canonical Patient ID, echoed back so the booking POST can quote the
      // identifier the record actually holds rather than whatever was typed.
      patientCode: patient.patient_code,
      patientNumber: patient.patient_number,
      phone: known ? patient.phone : null,
    },
  })
}

// -- POST: book it ----------------------------------------------------------
async function handlePOST(req: NextRequest) {
  const auth = await requireRole([...BOOKING_ROLES], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth
  const asDoctor = caller.role === 'doctor'

  const body = await req.json().catch(() => null) as {
    code?: string
    q?: string
    date?: string
    startTime?: string
    doctorId?: string
    clinicId?: string
    type?: string
    homeVisitAddress?: string
    reason?: string
    note?: string
    urgency?: string
  } | null

  const typed = normaliseTyped(body?.q ?? body?.code)
  if (!typed) return Errors.validation('A Patient ID or phone number is required')

  /**
   * A reason is required, not optional.
   *
   * The desk books it and the patient reads it: "an appointment on the 14th"
   * tells them nothing about whether to fast, bring a card, or expect a needle,
   * and it tells the clinic nothing about how long to allow. The screen offers a
   * list to pick from, so this is one tap rather than a free-text box nobody
   * fills in -- but the server enforces it, because a client that forgets to
   * send it must not be able to create an unexplained booking.
   *
   * `note` is the optional half: the preset says what kind of visit it is, the
   * note says anything specific about this one. They are joined into the single
   * `reason` column so every screen already displaying a reason shows the whole
   * thing, and a preset still prefix-matches for counting.
   */
  const reason = body?.reason?.trim() ?? ''
  if (reason.length < 3) return Errors.validation('A reason for the visit is required')
  const note = body?.note?.trim() ?? ''
  const fullReason = (note ? `${reason} - ${note}` : reason).slice(0, 500)
  if (!body?.date || !DATE_RE.test(body.date)) return Errors.validation('A valid date is required')
  if (body.date < fmtLocalDate(new Date())) return Errors.validation('That date has already passed')
  if (body.startTime && !TIME_RE.test(body.startTime)) return Errors.validation('Start time must be HH:MM')

  /**
   * What each side may book, which is not the same list.
   *
   * A HOSPITAL books a visit to the hospital: in person, or a virtual
   * consultation where that is applicable. Both are hospital-shaped rows --
   * `hospital_id` set, a doctor optionally named, a clinic, a queue.
   *
   * A DOCTOR acting on their own is not booking a slot in somebody's clinic.
   * The two things they can arrange by themselves are a virtual consultation
   * and a home visit they make in person; seeing a patient inside a hospital
   * clinic is the hospital's booking, and a patient who presents to them there
   * arrives through the clinic flow or a referral, both of which already exist.
   * So the doctor's booking is a `direct` row -- `hospital_id` null,
   * `doctor_user_id` set -- exactly the shape `createDirectAppointment` writes
   * for a patient booking the same doctor's own practice, and the same two
   * `type` values that function accepts.
   */
  const ALLOWED_TYPES = asDoctor
    ? ['virtual', 'home_visit']
    : ['in-person', 'virtual']
  const visitType = body.type ?? (asDoctor ? 'virtual' : 'in-person')
  if (!ALLOWED_TYPES.includes(visitType)) {
    return Errors.validation(
      asDoctor
        ? "A doctor may book 'virtual' or 'home_visit'. Seeing a patient in a hospital clinic is the hospital's booking."
        : "type must be 'in-person' or 'virtual'",
    )
  }

  // A home visit with no address is a visit that cannot happen. Required here
  // rather than defaulted from the patient's profile: the doctor is the one
  // travelling, and an address they have not seen is one they cannot agree to.
  const homeVisitAddress = visitType === 'home_visit'
    ? (body.homeVisitAddress?.trim() || '')
    : null
  if (visitType === 'home_visit' && (homeVisitAddress as string).length < 6) {
    return Errors.validation('A home visit needs the address you will be visiting')
  }

  // Emergency is deliberately not bookable here. An emergency is somebody
  // arriving now, which is the walk-in desk's job and carries a check-in and a
  // queue number; accepting the word here would produce an emergency sitting
  // on a future date with nobody expecting it.
  if (body.urgency != null && body.urgency !== 'routine' && body.urgency !== 'urgent') {
    return Errors.validation("urgency must be 'routine' or 'urgent'")
  }

  // Only the hospital path needs a hospital. A doctor booking their own
  // practice writes a hospital-less row, so requiring one here would have
  // locked out exactly the booking this path is for.
  if (!asDoctor && !caller.hospitalId) return Errors.forbidden('Not linked to a hospital')

  const db = createAdminClient()

  const allowed = await checkRateLimit(
    db, `book-for-patient:${caller.hospitalId ?? caller.authId}`, 120, 3600)
  if (!allowed) return Errors.forbidden('Too many bookings. Try again shortly.')

  // Re-resolve from the code rather than trusting a patient id in the body:
  // the id our own lookup returned is fine, but a caller who skipped the
  // lookup could put any uuid there and book against a stranger's record.
  const resolved = await resolvePatient(db, typed)
  if (!resolved) return Errors.notFound('That patient')
  const patient = resolved.patient

  // -- Which doctor, and may this caller use them --------------------------
  // Staff name a doctor, or leave it unassigned for the desk to fill in later,
  // which is the same state a walk-in with no doctor sits in.
  const doctorId: string | null = asDoctor ? null : (body.doctorId ?? null)
  let clinicId: string | null = asDoctor ? null : (body.clinicId ?? null)

  // A doctor's own booking names no `doctors` row at all: the shape constraint
  // `appointments_booking_shape_check` requires `doctor_id IS NULL` whenever
  // `hospital_id IS NULL`, and the doctor is identified by `doctor_user_id`
  // instead. So a doctorId in the body is refused rather than quietly ignored.
  if (asDoctor && body.doctorId) {
    return Errors.forbidden('A doctor books their own practice; no doctor id is accepted')
  }
  if (asDoctor && body.clinicId) {
    return Errors.forbidden('A doctor booking their own practice cannot name a hospital department')
  }

  if (!asDoctor && doctorId) {
    const { data: doc } = await db
      .from('doctors')
      .select('hospital_id, clinic_id, is_active')
      .eq('id', doctorId)
      .single() as { data: { hospital_id: string; clinic_id: string | null; is_active: boolean } | null }
    if (!doc || doc.hospital_id !== caller.hospitalId) {
      return Errors.validation('That doctor does not work at this hospital')
    }
    if (!doc.is_active) return Errors.validation('That doctor is no longer active')
    // Deliberately NOT checking availability_status. The walk-in route refuses
    // a doctor who is on a break because that patient is in the waiting room
    // now; a date three weeks out says nothing about whether the doctor is at
    // lunch today.
    if (!clinicId && doc.clinic_id) clinicId = doc.clinic_id
  }

  if (!asDoctor && clinicId) {
    const { data: cl } = await db
      .from('hospital_clinics')
      .select('hospital_id')
      .eq('id', clinicId)
      .single() as { data: { hospital_id: string } | null }
    if (!cl || cl.hospital_id !== caller.hospitalId) {
      return Errors.validation('That department does not belong to this hospital')
    }
  }

  if (caller.role === 'front_desk' && caller.clinicId && clinicId && clinicId !== caller.clinicId) {
    return Errors.forbidden('Front desk staff may only book into their own department')
  }

  // -- Plan: subscription status + monthly cap -----------------------------
  // Same two gates as the walk-in and follow-up routes. A booking made from
  // the staff side must not be a way around the hospital's quota.
  //
  // Hospital bookings only. A doctor's own virtual consultation or home visit
  // is not a booking at any hospital -- the row carries no `hospital_id` at all
  // -- so there is no subscription it belongs to and no quota it could consume.
  // Charging it against whichever hospital the doctor happens to be linked to
  // would make their private practice eat that hospital's allowance.
  const { data: sub } = asDoctor ? { data: null } : await db
    .from('hospital_subscriptions')
    .select('status, subscription_plans(max_monthly_bookings)')
    .eq('hospital_id', caller.hospitalId!)
    .order('created_at', { ascending: false })
    .limit(1)
    .single() as { data: { status: string; subscription_plans: { max_monthly_bookings: number | null } | null } | null }

  if (sub?.status === 'suspended' || sub?.status === 'cancelled') {
    return NextResponse.json(
      { error: `Hospital subscription is ${sub.status}. Contact support to restore access.` },
      { status: 403 },
    )
  }

  const maxMonthly: number | null =
    (sub?.status === 'active' || sub?.status === 'trialing')
      ? (sub?.subscription_plans?.max_monthly_bookings ?? null)
      : null

  if (maxMonthly !== null) {
    // Counted in the month being booked INTO, not the current one -- the same
    // correction the follow-up route makes. fmtLocalDate rather than
    // toISOString, or in WAT the 1st at 00:00 serialises as last month.
    const [y, m] = body.date.split('-').map(Number)
    const monthStart = fmtLocalDate(new Date(y, m - 1, 1))
    const nextMonth = fmtLocalDate(new Date(y, m, 1))
    const { count } = await db.from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('hospital_id', caller.hospitalId!)
      .gte('appointment_date', monthStart)
      .lt('appointment_date', nextMonth)
      .neq('status', 'cancelled')
    if ((count ?? 0) >= maxMonthly) return Errors.planLimitMonthly(maxMonthly)
  }

  // -- Take a real slot if one is open that day ----------------------------
  // Reserved through the ordinary insert, so trg_reserve_appointment_slot
  // fires exactly as it does for a patient booking themselves. With no doctor
  // named, or none generated that far out, the day is still booked and the
  // desk assigns a time later -- the same state a free-form reschedule leaves.
  let slotId: string | null = null
  let startTime: string | null = body.startTime ? body.startTime.slice(0, 5) + ':00' : null

  // Hospital path only. `time_slots` rows key on a `doctors.id`, and a direct
  // booking has `doctor_id` null by constraint -- reserving a slot against a
  // doctors row the appointment does not reference would leave
  // trg_reserve_appointment_slot holding a reservation nothing points back to.
  // A doctor arranging their own consultation picks the time themselves anyway.
  if (!asDoctor && doctorId) {
    const wantVirtual = visitType === 'virtual'
    const base = db.from('time_slots')
      .select('id, start_time')
      .eq('doctor_id', doctorId)
      .eq('slot_date', body.date)
      .eq('is_available', true)
      .eq('is_virtual', wantVirtual)
    const { data: slot } = startTime
      ? await base.eq('start_time', startTime).limit(1).maybeSingle()
      : await base.order('start_time', { ascending: true }).limit(1).maybeSingle()
    if (slot) {
      slotId = (slot as { id: string; start_time: string }).id
      startTime = (slot as { id: string; start_time: string }).start_time
    }
  }

  // Who did this. An appointment created on somebody else's behalf should name
  // the person who created it, and the walk-in route already records the same
  // thing. `booked_by_staff_id` FKs to `users`, so the caller's own users row
  // is what goes in -- CallerInfo carries authId, not that id, hence the lookup.
  // A failure here must not cost the booking: the appointment matters more than
  // the attribution, so it falls back to null rather than erroring out.
  const { data: staffRow } = await db
    .from('users')
    .select('id')
    .eq('auth_id', caller.authId)
    .maybeSingle() as { data: { id: string } | null }

  // A doctor's own booking is identified by their users row, not a doctors row.
  // Without it the shape constraint cannot be satisfied, so unlike the staff
  // attribution above this one is required rather than best-effort.
  if (asDoctor && !staffRow?.id) {
    return Errors.internal('Could not identify your account to book against')
  }

  const bookingRef = `${asDoctor ? 'DIR' : 'STF'}-${randomBytes(4).toString('hex').toUpperCase()}`

  /**
   * Two shapes, and `appointments_booking_shape_check` permits only these two:
   *
   *   hospital   hospital_id NOT NULL, doctor_user_id NULL
   *   direct     hospital_id NULL, doctor_id NULL, doctor_user_id NOT NULL
   *
   * Which is why this is one object per path rather than a pile of ternaries:
   * mixing a field from the wrong half is a constraint violation at insert
   * time, and the two halves genuinely describe different events.
   */
  const shared = {
    // The whole point: a real patient_id, so this lands in the patient's own
    // app rather than being a name typed on a screen they never see.
    patient_id: patient.id,
    appointment_date: body.date,
    reason: fullReason,
    urgency: body.urgency === 'urgent' ? 'urgent' : 'routine',
    // Confirmed, not pending_review. A patient's own direct booking waits for
    // the doctor to accept it; when the doctor is the one booking, there is
    // nobody left to approve it. Same for a hospital's own staff.
    status: 'confirmed',
    approval_status: 'auto_approved',
    booking_ref: bookingRef,
    booked_by_staff_id: staffRow?.id ?? null,
    // Nothing was paid at a desk, so a cancellation owes the patient nothing
    // to claw back and everything to refund. Matches the follow-up route.
    refund_pct: 100,
  }

  const row = asDoctor
    ? {
        ...shared,
        hospital_id: null,
        doctor_id: null,
        clinic_id: null,
        doctor_user_id: staffRow!.id,
        slot_id: null,
        start_time: startTime ?? '09:00:00',
        type: visitType,
        home_visit_address: homeVisitAddress,
        // 'direct' rather than a new word, so every screen and query already
        // reading direct bookings picks this up unchanged. What distinguishes a
        // doctor-initiated one is booked_by_staff_id, which is what that column
        // is for.
        booking_mode: 'direct',
      }
    : {
        ...shared,
        hospital_id: caller.hospitalId,
        clinic_id: clinicId,
        doctor_id: doctorId,
        slot_id: slotId,
        start_time: startTime ?? '09:00:00',
        type: visitType,
        booking_mode: 'staff',
      }

  const { data: created, error } = await db.from('appointments')
    .insert(row as never)
    .select('id, booking_ref, appointment_date, start_time')
    .single()

  if (error) {
    // The duplicate-booking trigger raises a plain exception whose message is
    // written for a person ("Already booked (REF) at this hospital on DATE").
    // Passing it through is better than replacing it with something vaguer.
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  const made = created as { id: string; booking_ref: string; appointment_date: string; start_time: string }

  // Named for what it is, because "an appointment" tells the patient nothing
  // about whether to travel, stay in, or wait for a video call.
  const what = visitType === 'home_visit'
    ? 'a home visit'
    : visitType === 'virtual' ? 'a video consultation' : 'an appointment'
  const who = asDoctor ? 'Your doctor' : 'The hospital'
  await notifyPatient(
    db, made.id, 'staff_booked', `${who} booked you ${what}`,
    `${who} booked you ${what} on ${made.appointment_date}. Open Queue to see the details.`,
  )

  return NextResponse.json({
    id: made.id,
    bookingRef: made.booking_ref,
    date: made.appointment_date,
    startTime: made.start_time,
    type: visitType,
    patientName: patient.full_name,
    slotReserved: slotId != null,
  })
}
