# Queue — API Routes Reference
**Updated:** July 2026 · All routes are Next.js Route Handlers under `web/src/app/api/`

Auth guard legend:
- **`requireRole([...])`** — reads session cookie, resolves role via service key, returns 401/403 if not in the allowed list
- **`getServerUser()`** — basic session check only (any authenticated user)
- **`createAdminClient()`** — service-role Supabase client used inside routes; bypasses RLS

---

## Auth

### `POST /api/auth/signout`
Clears all Supabase auth cookies (`sb-{ref}-auth-token` and `.0/.1/.2`) and redirects to `/login`.

| Field | Value |
|---|---|
| Auth | None required |
| Body | None |
| Returns | 302 redirect to `/login` |

---

### `GET /api/clear-session`
Emergency escape hatch — wipes all `sb-*` cookies and redirects to `/login`. Use when a corrupted session cookie causes every server request to crash.

| Field | Value |
|---|---|
| Auth | None required |
| Returns | 302 redirect to `/login` |

---

## Role Resolution

### `GET /api/me/role`
Resolves the caller's role from their session. Used by `AdminContext` on every dashboard load.

| Field | Value |
|---|---|
| Auth | Session cookie |
| Returns | `{ role, hospitalId?, clinicId?, doctorId?, displayName }` or `null` |

**Role resolution order** (updated after Task 10's `clinic_admins` cleanup — the table's
`auth_user_id` column was dropped; every clinic_admin/front_desk row now resolves via
`user_id` only, confirmed zero rows depended on the old column):
1. Active row in `platform_admins` (by `user_id`) → `super_admin`
2. Row in `hospital_admins` with `role IN ('admin', 'owner')` → `hospital_admin`; `role = 'front_desk'` → `front_desk`
3. Row in `clinic_admins` (by `user_id`) → `clinic_admin` or `front_desk` (by `role` column)
4. Row in `doctors` (by `user_id`, then `auth_user_id`) → `doctor`

`requireRole()` (`web/src/lib/supabase/auth-server.ts`) follows the same order and is
the one place this logic should live — `/api/me/role` and `admin-api.ts`'s
`getUserRole()` duplicate it for historical reasons; keep all three in sync if this
order ever changes.

---

## Onboarding

### `POST /api/onboarding`
Registers a new hospital. Called from the onboarding wizard after the owner signs up.

| Field | Value |
|---|---|
| Auth | `getServerUser()` — any authenticated user |
| Creates | `hospitals`, `hospital_admins` (owner), `hospital_specialties`, `hospital_operating_hours`, `hospital_subscriptions`, `hospital_clinics` (multi-clinic) |

**Body:**
```json
{
  "name": "string",
  "type": "General | Specialist | Teaching",
  "description": "string?",
  "registrationNumber": "string?",
  "mdcnNumber": "string?",
  "address": "string",
  "city": "string",
  "state": "string",
  "phone": "string?",
  "email": "string?",
  "whatsapp": "string?",
  "clinicModel": "single | multi",
  "clinics": [{ "name": "string", "description": "string?" }],
  "accepts_virtual": "boolean",
  "emergency_hours": "boolean",
  "specialtyIds": ["uuid"],
  "hours": [{ "day": 0, "open": "08:00", "close": "17:00", "closed": false }],
  "planId": "uuid?"
}
```

**Returns:** `{ success: true, hospitalId: uuid }`

---

## Geocode

### `GET /api/geocode?q={address}`
Nominatim proxy with server-side rate limiting (1.1 s between calls) and in-process cache. Prevents browsers from calling Nominatim directly and hitting rate limits across tabs.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Returns | `{ lat: string, lon: string }` or `null` |

---

## Doctors

### ~~`POST /api/doctors`~~ / ~~`POST /api/doctors/create`~~ (removed)
Both manual-entry routes (create a `doctors` row from scratch, optionally with an
auto-generated or admin-supplied portal login) were removed so hospitals can no longer
mint doctor accounts themselves. `POST /api/doctors/link` (below) is now the only way to
add a doctor — every doctor is a real, self-registered account from the `doctors/` app.
The `/dashboard/doctors/add` page and its "+ Invite Doctor" entry point are gone too.

---

### `GET /api/doctors/link?code=XXXXXX`
Lookup step before actually linking — resolves a Doctor ID to an account so the admin can
confirm whose account they're about to link and choose the specialty before finalizing
(specialty is a per-hospital `doctors` row column, not global to the person — the same
doctor can be Pediatrics at one hospital and General Practice at another).

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'], req)` |
| Returns | `{ fullName, alreadyLinked: boolean, suggestedSpecialtyId, suggestedSpecialtyName }` — the suggestion comes from the doctor's oldest existing `doctors` row, if any |

### `POST /api/doctors/link`
Links an existing, independent doctor account (self-registered via the `doctors/` app — see
`users.active_hospital_id` in the schema doc) to the caller's hospital, by inserting a new
`doctors` row that shares that account's `user_id`. If the doctor was previously linked to
this same hospital and later deactivated, re-activates that row instead of inserting a
duplicate (and resets `availability_status` to `off_duty`). Copies profile fields (`title`,
`level`, `qualification`, `bio`, `years_experience`, `mdcn_number`, `avatar_url`) from the
doctor's oldest existing `doctors` row, if any, so they don't have to re-enter them per
hospital — `specialty_id` is the one field the admin picks explicitly (via the `GET` lookup
above) rather than auto-copying, since it's hospital-scoped. New rows default to
`availability_status: 'off_duty'` (not the table's `on_duty` default) so a newly linked
doctor isn't immediately assignable before anyone's confirmed they've actually started.
Subject to the plan's `max_doctors` seat limit.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'], req)` |
| Body | `{ doctorCode: string, clinicId?: uuid, specialtyId?: uuid \| null }` — `doctorCode` is the target doctor's `users.doctor_code`, a short 6-character code shown to them as their "Doctor ID" in the `doctors/` app (changed from the raw `users.id` UUID in `20260821000001` — shorter and human-typeable). Matched case-insensitively (uppercased server-side) |
| Returns | `{ id: uuid, relinked: boolean }` |

---

### `PATCH /api/doctors/[id]`
Updates an existing doctor's profile fields. If `email` is changed, also updates the Supabase Auth account.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Allowed fields | `full_name`, `title`, `specialty_id`, `consultation_fee`, `virtual_fee`, `years_experience`, `accepts_virtual`, `bio`, `qualification`, `mdcn_number`, `email` |
| Returns | `{ success: true }` |

---

### `POST /api/doctors/[id]/reset-password`
Resets the portal login password for a doctor (via `doctors.auth_user_id`).

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Body | `{ newPassword: string }` (min 8 chars) |
| Returns | `{ success: true }` |

---

### `POST /api/doctors/schedule`
Generates time slots for a doctor across a date range based on working days and slot duration.

| Field | Value |
|---|---|
| Auth | Session cookie; caller must be `hospital_admin` with role `admin` or `owner` |

**Body:**
```json
{
  "doctor_id": "uuid",
  "working_days": [1, 2, 3, 4, 5],
  "start_time": "08:00",
  "end_time": "17:00",
  "slot_duration": 20,
  "days_ahead": 30,
  "accepts_virtual": false,
  "clear_existing": true
}
```

- `working_days`: array of day-of-week integers (0=Sun … 6=Sat)
- `slot_duration`: one of `10, 15, 20, 30, 45, 60`
- `days_ahead`: 1–180
- `clear_existing`: if true, deletes existing unbooked (`booked_count = 0`) future slots first
- Inserts in batches of 500

**Returns:** `{ success: true, inserted: number }`

---

### `GET /api/doctors/schedule?doctor_id={uuid}`
Returns all upcoming time slots for a doctor (from today, up to 1000 rows).

| Field | Value |
|---|---|
| Auth | Session cookie |
| Returns | `{ slots: [{ id, slot_date, start_time, end_time, is_virtual, booked_count, max_capacity, is_available }] }` |

---

## Dependents *(added Aug 2026, migration `20260827000001`)*

Real-account dependent linking — a caretaker links to another, independently-registered patient
account (e.g. a child or elderly parent) by a short Patient ID, same two-step shape as doctor
linking but patient-authed (`getServerUser`, any logged-in patient — no staff role involved).
Replaces the old profile-only `dependents` table (name/DOB/relationship, no login), which is kept
around only for historical rows.

### `GET /api/dependents/link?code=XXXXXX`
Lookup step before linking, so the caretaker can confirm whose account they're about to link.

| Field | Value |
|---|---|
| Auth | `getServerUser(req)` |
| Returns | `{ fullName, dateOfBirth, alreadyLinked }` |

### `POST /api/dependents/link`
Links the caller's account (caretaker) to a dependent's account by their `patient_code`. Rejects
linking your own code, and rejects (with a clean error, backed by a DB unique constraint on
`dependent_links(dependent_id) WHERE status='active'`) if the target already has an active
caretaker. Rate-limited (`dependents-link:{caller.id}`, 20/hour).

| Field | Value |
|---|---|
| Auth | `getServerUser(req)` |
| Body | `{ code: string, relationship: 'spouse' \| 'child' \| 'parent' \| 'sibling' \| 'other' }` |
| Returns | `{ id: uuid, fullName: string }` |

### `POST /api/dependents/unlink`
Ends a caretaker/dependent relationship. The caretaker can always end it; the dependent can only
self-unlink once they're 18+ (`calcAge` on their own `date_of_birth` — unknown DOB is treated as
**not** eligible, same safe-default precedent as the clinic age/gender restriction feature).

| Field | Value |
|---|---|
| Auth | `getServerUser(req)` |
| Body | `{ linkId: uuid }` |
| Returns | `{ success: true }` |

### `GET /api/dependents/linked`
One call powers both halves of the mobile Dependents screen.

| Field | Value |
|---|---|
| Auth | `getServerUser(req)` |
| Returns | `{ managing: [{ linkId, relationship, dependent: { id, full_name, date_of_birth, gender } }], managedBy: { linkId, relationship, caretaker: { id, full_name } } \| null }` |

### Booking for a linked dependent — `appointments.patient_id` is the dependent's own account
A booking made on behalf of a linked dependent sets `patient_id` to the **dependent's own
`users.id`**, not the caretaker's — medically correct, since history then follows the real person
(and survives them unlinking at 18+). `POST /api/payments/initialize` had to be extended for this:
it now allows `caller.id !== resolved.patientId` when the caller has an active `dependent_links`
row for that patient (previously payment could only ever be initiated by `patient_id` itself).
`payments.patient_id` is unchanged — still always the payer (`caller.id`), so this is the entire
"caretaker always pays" implementation; no wallet/billing infrastructure was needed.

**Found only by testing a real insert, not by reading RLS**: a pre-existing `BEFORE INSERT` trigger,
`fn_set_appointment_patient_id`, unconditionally overwrote `patient_id` to the caller's own id on
every direct client insert — presumably why the old `dependent_id` column existed as a workaround
in the first place. Fixed (as part of `20260827000001`) to only force it back when the client's
`patient_id` isn't in `current_patient_ids()` (self or an active dependent) — see
`Queue-Database-Schema.md` for the full trigger change and the anti-spoofing behavior it preserves.

---

## Clinic Staff

### `POST /api/clinic-staff`
Creates a clinic staff member (clinic_admin or front_desk). Creates Supabase Auth user + users profile + clinic_admins row.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Body | `{ clinicId, hospitalId, staffName, staffEmail, tempPassword, role: 'clinic_admin' | 'front_desk' }` |
| Returns | `{ success: true }` |

Scoping (added after a cross-tenant IDOR was found — a clinic admin at Hospital A could
previously POST Hospital B's IDs): `hospitalId` must equal `caller.hospitalId` unless
`super_admin`; `clinicId` must belong to that `hospitalId`; a `clinic_admin` caller may
only create staff in their own clinic and may only create `front_desk` (not another
`clinic_admin`). `role` is allowlisted and `tempPassword` must be ≥12 characters.

---

### `PATCH /api/clinic-staff`
Updates a staff member's name and/or email. Also syncs email to Supabase Auth if changed.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Body | `{ staffId: uuid, full_name?: string, email?: string }` |
| Returns | `{ success: true }` |

---

### `DELETE /api/clinic-staff`
Deactivates a staff member (sets `clinic_admins.is_active = false`). Does not delete the Auth account.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Body | `{ staffId: uuid }` |
| Returns | `{ success: true }` |

---

### `POST /api/clinic-staff/reset-password`
Resets the login password for a clinic staff member (resolved via `clinic_admins → users → auth_id`).

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin', 'hospital_admin', 'clinic_admin'])` |
| Body | `{ staffId: uuid, newPassword: string }` (min 8 chars) |
| Returns | `{ success: true }` |

---

## Clinics

### `GET /api/clinics?hospitalId={uuid}`
Returns all clinics for a hospital.

| Field | Value |
|---|---|
| Auth | `getServerUser()` |
| Returns | Array of clinic records |

---

### `GET /api/clinics/{clinicId}/hours`
Returns a single clinic's operating hours. Not ownership-gated (unlike `GET /api/clinics/{clinicId}` itself, which manages a clinic's own settings) — any authenticated user, same as `GET /api/clinics?hospitalId=`, since reading a clinic you don't belong to is inherent to referring a patient there.

| Field | Value |
|---|---|
| Auth | `getServerUser()` |
| Returns | `{ hours: DayHours[], isCustom: boolean }` — `isCustom: false` means this clinic never set its own hours; callers should fall back to the hospital's hours (`GET /api/public/hospitals/{id}/hours`) instead of treating the returned defaults as authoritative |

---

### `POST /api/clinics`
Creates a new clinic within a hospital. Optionally creates a clinic_admin account at the same time.

| Field | Value |
|---|---|
| Auth | `getServerUser()` |
| Body | `{ hospitalId, clinicName, subAdminName?, subAdminEmail?, tempPassword?, serviceTags? }` |
| Returns | `{ success: true, clinicId: uuid }` |

> If admin creation fails, the clinic is rolled back to keep data consistent.

---

## Walk-in Appointments

### `GET /api/appointments/for-patient?q={identifier}`
Finds the patient a member of staff is about to book for. Exact match only -- no prefix,
partial or name search. (`?code=` is still accepted as the older parameter name.)

| Field | Value |
|---|---|
| Auth | `requireRole(['hospital_admin', 'clinic_admin', 'front_desk', 'doctor'])` |
| Returns | `{ found: boolean, knownHere?: boolean, matchedOn?: 'patient_code' \| 'patient_number' \| 'phone', patient?: { id, fullName, patientCode, patientNumber, phone } }` |

**Three identifiers, one parameter.** A desk types whatever the patient offers and should
not have to classify it first, so the route decides by shape:

| Column | Shape | Where staff get it |
|---|---|---|
| `users.patient_code` | 6 chars, no dash, unambiguous alphabet (no I, L, O, 0, 1) -- `K7M2PQ` | The patient app labels this **"Patient ID"**, offers it to copy, and puts it in the queue-pass QR |
| `users.patient_number` | `QUE-00123` | The hospital's own record number, off a file. The patient app calls it "Hospital record number" |
| `users.phone` | `0803 123 4567` however written | The patient says it, or it is already on the folder |

(The first build of this route matched `patient_number` only, so a desk typing the ID
straight out of the patient's app was told no patient had it -- for every patient.)

Shape rules: six or more characters that are all digits, spaces, dashes, brackets or a
leading `+` is a phone number, and is **never** then retried as a code -- otherwise a run
of digits could collide with somebody's record number. Anything else is tried as
`patient_code` first (a six-character input is never tried as a record number), then as
`patient_number`. `matchedOn` names which answered.

Each identifier is tried in the forms people actually write it. A record number without
its dash (`QUE00123`) finds `QUE-00123`. `users.phone` is free text with no normalisation
on the way in, so a mobile number is tried as `08031234567`, `+2348031234567`,
`2348031234567` and `8031234567`. All exact matches -- never a `LIKE` or a suffix search,
which would let a partial number find somebody.

**Rate limits are split, because the two identifier kinds are not equally safe to guess
at.** A Patient ID is a six-character code from a 31-character alphabet that exists only
inside Queue, so there is no list of plausible ones to work through: 60/hour. Nigerian
mobile numbers are a small, dense, well-known space and somebody can type in a number they
already have for a person they are curious about: **15/hour**. Keyed per hospital, or per
account for a caller with no hospital link.

Neither limit is the real protection. That is the disclosure rule: a patient with no prior
appointment at the caller's hospital yields **a display name and nothing else** --
`phone` null, email and date of birth never sent -- whichever identifier found them.

Scoping, and why it differs from the walk-in lookup below: a Patient ID resolves
platform-wide here, but a patient with no prior appointment at `caller.hospitalId`
comes back as a **display name and nothing else** -- `phone` is null, and email and
date of birth are never sent at all. `knownHere` says which of the two it gave, so the
booking screen can explain the missing phone number rather than look broken.

The walk-in lookup's prior-relationship rule is aimed at the *phone-number* probe: a
staff member can type in a number they already have for somebody and learn something
about them. A Patient ID exists for the opposite purpose -- the patient reads it out so
somebody can act on their record -- and carries no meaning outside Queue, so there is no
population of known codes to walk through. Phone lookup is **not** added here; it stays
behind the prior-relationship rule.

A code typed without its dash (`QUE00123`) is retried as `QUE-00123`. Both attempts are
exact matches.

---

### `POST /api/appointments/for-patient`
Books a future-dated appointment **for** a registered patient, linked to their account so
it appears in their own app. Never checks anybody in. Rate limited: 120/hour.

| Field | Value |
|---|---|
| Auth | `requireRole(['hospital_admin', 'clinic_admin', 'front_desk', 'doctor'])` |
| Notifies | `notifyPatient(..., 'staff_booked', ...)`, titled by visit type |

**The two sides book different things, and write different row shapes.**
`appointments_booking_shape_check` (from `20260817000001`) permits only two shapes, and
each path writes one of them:

| Caller | `type` allowed | Row shape | `booking_mode` |
|---|---|---|---|
| `hospital_admin`, `clinic_admin`, `front_desk` | `in-person`, `virtual` | `hospital_id` set, `doctor_id`/`clinic_id` optional, `doctor_user_id` null | `staff` |
| `doctor` | `virtual`, `home_visit` | `hospital_id` null, `doctor_id` null, `clinic_id` null, `doctor_user_id` = caller | `direct` |

A hospital books a visit to the hospital. A doctor acting alone can arrange only the two
things they can deliver themselves -- a video consultation, or a home visit they travel
to. Seeing a patient inside a hospital clinic is the *hospital's* booking; a patient
presenting to them there arrives through the clinic flow or a referral, both of which
already exist. So the doctor's row is the same `direct` shape `createDirectAppointment`
writes when a patient books that doctor's own practice, and takes the same two `type`
values. A doctor sending `in-person`, a `doctorId` or a `clinicId` is refused rather than
silently corrected; a hospital sending `home_visit` is refused too.

`home_visit` requires `homeVisitAddress` (min 6 chars). It is not defaulted from the
patient's profile: the doctor is the one travelling, and an address they have not seen is
one they cannot agree to.

Subscription status and the monthly cap are enforced on the **hospital path only**. A
doctor's own consultation belongs to no hospital -- the row carries no `hospital_id` -- so
there is no subscription it falls under, and charging it to whichever hospital the doctor
happens to be linked to would make their private practice eat that hospital's allowance.
A slot is likewise reserved only on the hospital path: `time_slots` rows key on a
`doctors.id`, and a direct booking has `doctor_id` null by constraint.

**Body:**
```json
{
  "code": "QUE-00123",
  "date": "YYYY-MM-DD",
  "startTime": "HH:MM?",
  "doctorId": "uuid?",
  "clinicId": "uuid?",
  "type": "in-person | virtual (hospital) · virtual | home_visit (doctor)",
  "homeVisitAddress": "string (required for home_visit)",
  "urgency": "routine | urgent?",
  "reason": "string (REQUIRED, min 3 chars)",
  "note": "string?"
}
```

`code` may equally be a phone number; `q` is accepted as the clearer alias.

**`reason` is required.** The patient reads it and needs to know whether to fast, bring a
card or expect a needle, and the clinic needs it to know how long to allow. The apps offer
a list to pick from (`HOSPITAL_REASONS` / `DOCTOR_REASONS` in
`packages/shared/lib/bookForPatient.ts` -- two lists, since a doctor on a video call is not
giving an injection), but the server enforces it so a client that forgets cannot create an
unexplained booking. `note` is the optional half and is joined on as
`"<reason> - <note>"`, kept in the one `reason` column so every screen already showing a
reason shows the whole thing and a preset still prefix-matches for counting.

Notes:

- The patient is re-resolved from `code` server-side. A `patientId` in the body is not
  accepted, so a caller who skipped the lookup cannot book against an arbitrary uuid.
- A `doctor` caller is always booked against their own `caller.doctorId`; naming any other
  doctor is `403`.
- `urgency: 'emergency'` is refused. An emergency is somebody arriving now, which is the
  walk-in desk's job and carries a check-in and a queue number.
- `availability_status` is deliberately **not** checked (unlike the walk-in route): whether
  a doctor is on a break today says nothing about a date three weeks out.
- If a real `time_slots` row is open that day it is reserved through the ordinary insert, so
  `trg_reserve_appointment_slot` fires as for any booking. Otherwise the day is booked with
  a placeholder time and `slotReserved: false` comes back, which the UI states.
- The duplicate-booking trigger's message is passed through verbatim; it names the clashing
  reference and date.

---

### `GET /api/appointments/walkin?patientNumber={ref}` or `?phone={phone}`
Looks up a registered patient by patient number or phone number for the walk-in intake form.

| Field | Value |
|---|---|
| Auth | `requireRole(['hospital_admin', 'clinic_admin', 'front_desk'])` |
| PHI note | `super_admin` excluded — patient contact details are PHI |
| Returns | `{ found: boolean, patient?: { id, full_name, phone, patient_number, email } }` |

Scoping: only matches a patient who has an existing appointment at `caller.hospitalId`
(`findLinkablePatient()`). This used to be a platform-wide lookup — any front desk
account could confirm whether a phone number or patient reference existed anywhere on
the platform. A patient with no prior relationship to the caller's hospital now returns
`found: false`; staff link the walk-in in person instead.

---

### `POST /api/appointments/walkin`
Creates a walk-in appointment. Attempts to link to a registered patient by patient_number or phone (same hospital-scoped lookup as the GET above). Enforces monthly booking cap (belt-and-suspenders above the DB trigger). Rate limited: 100/hour per hospital.

| Field | Value |
|---|---|
| Auth | `requireRole(['hospital_admin', 'clinic_admin', 'front_desk'])` |
| PHI note | `super_admin` excluded — walk-in intake creates patient records |

Scoping (added after a cross-tenant IDOR): `hospitalId` must equal `caller.hospitalId`
unless `super_admin`; `doctorId`/`clinicId`, if given, must belong to that hospital; a
`front_desk` caller may only book into their own clinic.

**Body:**
```json
{
  "hospitalId": "uuid",
  "patientName": "string",
  "patientPhone": "string?",
  "patientNumber": "string?",
  "doctorId": "uuid?",
  "clinicId": "uuid?",
  "date": "YYYY-MM-DD",
  "startTime": "HH:MM",
  "reason": "string?",
  "staffId": "uuid?"
}
```

**Returns:** `{ id: uuid, bookingRef: "WLK-XXXXXX", linked: boolean }`

> `linked: true` means the walk-in was matched and linked to an existing patient account.

---

## Referrals

### `POST /api/appointments/refer`
A doctor refers a patient they're seeing to a different hospital (or a specific doctor
there) — or to another clinic at their *own* hospital. Unlike every other
appointment-creation route, there is deliberately no `caller.hospitalId === target
hospital` check — a referral's whole point is (usually) crossing hospitals, though a
same-hospital referral to a colleague/clinic is allowed too. Mirrors walk-in's plan
checks (subscription status, monthly booking cap) but against the *receiving* hospital.
Rate limited: 20/hour per referring doctor. CORS-enabled (`20260821`) — called
cross-origin by the doctors/mobile apps' Refer screen, which silently failed in the
browser (blocked preflight, no error surfaced) before this route had `OPTIONS`/
`AUTH_CORS_HEADERS`.

`appointmentId` identifies both the patient being referred and (implicitly) the doctor
relationship — there's no separate `patientId` field. This is deliberate: `patient_id` on
`appointments` is nullable (null = unregistered walk-in, the common case since most
patients here are registered by front desk rather than self-booked), so a patientId-based
API would silently have no way to refer a walk-in at all. Identifying by appointment
instead works for both, pulling `walkin_patient_name`/`walkin_patient_phone` off that row
onto the new one when there's no linked account.

If that appointment is (still) `in_progress` at submit time **and** the caller passes
`completeOriginal: true`, creating the referral also marks it `completed` (and ends its
`virtual_sessions` row, if any) in the same request — one action ("refer and I'm done with
this patient") instead of a separate Refer then Complete. `completeOriginal` defaults to
`true` for backward compatibility, but the doctors/mobile Refer screen now sends it
explicitly, gated by an "Also complete this consultation" toggle that defaults **off** —
this is what lets a doctor send more than one referral out of the same visit (e.g.
Cardiology *and* Radiology) without the first one prematurely ending the consult; they
complete it themselves afterwards (via `start_consultation`/`end_consultation`, i.e. the
Queue's End button) once actually done, or flip the toggle on for the last referral. Even
with `completeOriginal: true`, this is best-effort: if the appointment was already
completed/changed by someone else in the meantime, the referral itself still succeeds and
`originalCompleted` comes back `false`.

| Field | Value |
|---|---|
| Auth | `requireRole(['doctor'])` — doctors only |
| Relationship check | `appointmentId` must belong to the caller (`doctor_id` or `assigned_doctor_id`) at their own hospital — otherwise this becomes a way to book on behalf of any patient on the platform |

**Body:**
```json
{
  "appointmentId": "uuid",
  "receivingHospitalId": "uuid",
  "receivingDoctorId": "uuid?",
  "receivingClinicId": "uuid?",
  "date": "YYYY-MM-DD",
  "startTime": "HH:MM",
  "type": "in-person | virtual",
  "reason": "string?",
  "referralReason": "string",
  "urgency": "routine | urgent | emergency?",
  "paymentMethod": "string?",
  "completeOriginal": "boolean? (default true)"
}
```

**Returns:** `{ id: uuid, bookingRef: "REF-XXXXXXXX", approvalStatus: string, originalCompleted: boolean }`

The created appointment has `booking_mode: 'referral'`, `hospital_id`/`doctor_id` set to
the *receiving* side, and `referred_by_doctor_id`/`referring_hospital_id`/`referring_clinic_id`/
`referral_reason` set from the caller — see `Queue-Database-Schema.md`.
`referring_clinic_id` is the *referring* doctor's own clinic (denormalised server-side, not
client-supplied) — separate from `receivingClinicId`, which targets a clinic on the
receiving side. `approval_status` follows the receiving hospital's own `approval_mode`,
same as a patient self-booking.

### `GET /api/public/hospitals/{id}/hours`
Unauthenticated, same as the sibling `GET /api/public/hospitals/{id}` route. Used by the
referral UI (web and mobile) to restrict the date/time picker to days the receiving
hospital is actually open, and to warn (non-blocking) when an emergency referral is being
sent to a hospital that looks closed right now and has no 24/7 or emergency-hours flag.

| Field | Value |
|---|---|
| Auth | None |
| Returns | `{ hours: DayHours[] }`, `DayHours = { day: 0-6, open: "HH:MM", close: "HH:MM", closed: boolean }` |

An emergency referral skips the date/time picker entirely (sent for today, right now) —
it doesn't skip the hours *check*, just the manual selection.

---

## Direct Booking *(added Aug 2026, migration `20260817000001`)*

A patient booking a doctor **directly** — virtual consult or home visit, no hospital
involved at all. See `Queue-Database-Schema.md`'s `appointments` and `doctor_profiles`
sections for the underlying `doctor_user_id`/`hospital_id IS NULL` shape. Creation itself
isn't a route — it's a direct authenticated-client insert into `appointments`
(`mobile/lib/api.ts`'s `createDirectAppointment()`), same pattern as every other
patient-initiated booking in this app; the existing `"Patients can create their own
appointments"` RLS policy already permits it unmodified (keyed only on `patient_id`, no
`hospital_id` involved).

The routes below are all called **cross-origin** by the `doctors/` app (and, for the
public ones, `mobile/`) running in a browser at a different port than this Next.js app —
unlike the public hospital routes (`Access-Control-Allow-Origin`-only), the authenticated
ones here carry a non-simple `Authorization` header and use non-GET methods, so they need
full CORS handling: a real `OPTIONS` preflight response and the same headers on every
response including errors. See `web/src/lib/cors.ts`.

### `GET/PATCH /api/doctors/profile`
The caller's own `doctor_profiles` row — fee, direct-booking opt-ins, phone visibility,
and public-profile fields (title/specialty/bio/qualification/years). Any signed-in account
may read/write its own row; PATCH upserts (`onConflict: 'user_id'`), so the first save
creates the row.

| Field | Value |
|---|---|
| Auth | `getServerUser()` — any authenticated user |
| PATCH Body | Partial: `{ title?, specialty_id?, bio?, qualification?, years_experience?, virtual_fee?, home_visit_fee?, accepts_direct_virtual?, accepts_direct_home_visit?, show_phone_to_patients? }` |
| Returns | `{ profile: DoctorProfileRow | null }` |

### `GET/POST /api/doctors/qualifications`, `DELETE /api/doctors/qualifications/{id}`
The caller's own uploaded credential documents, stored in the private `doctor-credentials`
Storage bucket. GET/POST responses include a signed URL (5-minute TTL) per document, not a
raw storage path — the bucket is never read directly by a client.

| Field | Value |
|---|---|
| Auth | `getServerUser()` — any authenticated user; DELETE also checks the document belongs to the caller |
| POST Body | `multipart/form-data`: `file` (PDF/JPEG/PNG/WEBP, max 10MB), `title` (string) |
| Returns | GET: `{ documents: [{ id, title, uploadedAt, url }] }`. POST: `{ document: { id, title, uploaded_at, url } }`. DELETE: `{ success: true }` |

### `GET /api/public/areas` · `GET /api/public/areas?state={state}`
The places that actually have hospitals on Queue, for the search filters. Unauthenticated.

| Field | Value |
|---|---|
| Returns (no param) | `{ states: { name, count }[], hasLga: boolean }` |
| Returns (with `state`) | `{ state, cities: { name, count }[], lgas: { name, count }[], hasLga }` |

Derived from registered hospitals rather than from a list of Nigeria's 36 states and 774
LGAs, so **every option returns at least one result**. A patient who picks "Zamfara" and
gets an empty list learns nothing about whether Queue covers Zamfara or whether the app is
broken; each option carries its count so the UI can say how many.

`city` and `state` are free text on `hospitals`, filled in by whoever registered each one,
so the same place arrives spelled several ways. Grouping is on a trimmed, lower-cased key
and the label returned is the **commonest** spelling, not the first seen.

`lgas` is `[]` until `hospitals.lga` exists and is populated (migration
`20261202000001`, not applied). The route probes for the column and falls back to a select
without it, so it works either side of that migration; `hasLga` says which. The client
renders the LGA row only when the array is non-empty, so no filter is ever offered with
nothing behind it.

---

### `GET /api/public/doctors/search`
Unauthenticated directory of **every registered, active doctor** — not just ones who opted
into direct (no-hospital) bookings (changed `20260821`: source of truth is now `doctors`,
one row per hospital affiliation, grouped by `user_id` into one entry per person with
`hospitals: [{id,name}]` listed; `doctor_profiles` — only guaranteed to exist for a doctor
who's touched direct-booking settings — is joined on top for fee/bio/direct-booking
capability where present). A doctor with no `doctor_profiles` row still appears, just with
`acceptsDirectVirtual`/`acceptsDirectHomeVisit` both `false` and only bookable via one of
`hospitals`. Phone number is redacted server-side unless `show_phone_to_patients` is set —
never left to the client to decide.

| Field | Value |
|---|---|
| Auth | None |
| Query | `q?` (name/specialty substring), `specialtyId?`, `visitType?` (`virtual` \| `home_visit` — filters to doctors who specifically opted into that direct-booking type; omit to show every doctor regardless of direct-booking status) |
| Returns | `{ doctors: IndependentDoctor[] }` — safe fields only, `phone` possibly `null`, `hospitals: [{id,name}][]` |

### `GET /api/public/doctors/{id}`
Full public profile for one doctor (`{id}` is their `users.id`, i.e. their "Doctor ID").
404s only if the account isn't a registered doctor at all (no `doctor_profiles` row and no
active `doctors` link) — no longer requires having opted into direct booking (changed
`20260821`). `title`/`level`/`specialty`/`qualification`/`yearsExperience` fall back to the
doctor's oldest active `doctors` row when no `doctor_profiles` row exists. Includes
qualification documents as signed URLs.

| Field | Value |
|---|---|
| Auth | None |
| Returns | `{ doctor: IndependentDoctorProfile }` (adds `documents: [{ id, title, url }]` and `hospitals` to the search shape) or 404 |

### `GET|POST /api/appointments/{id}/cancel`
A patient cancelling their own booking, and the refund decision that goes with it.

`GET` is a dry run: it answers "what would cancelling cost me right now?" so the app can
tell the patient before they confirm rather than after. `POST` cancels and, if a refund is
due, sends it.

Exists because the decision is about money. Cancelling used to be a direct client write
(`cancelAppointment()` in `packages/shared/lib/api.ts`) in which the **app** computed
`refund_pct` from the phone's clock — 100% with more than a day's notice, 50% otherwise —
and wrote the number into the row. Harmless while nothing read `refund_pct` and no money
ever moved; untenable once a refund reverses a real charge, since the number was being
chosen by the device asking for it. The window is now measured server-side from the
appointment's own `appointment_date`/`start_time`.

The policy lives in `web/src/lib/refund-policy.ts` (pure, tested in
`refund-policy.test.ts`) and is applied by `web/src/lib/refunds.ts`:

- **not approved** (rejected, or expired undecided) → refunded in full, whatever the date
- **patient cancelled ≥ 24h before** → refunded in full
- **patient cancelled < 24h before**, or a no-show → **no refund**; the slot was held and
  could not be refilled. A no-show instead keeps its 48-hour free-rebooking window, which
  `mark_no_show` grants and which is a credit, not a refund
- **hospital cancelled a booking it had already approved** → refunded in full. An
  inference from the two stated rules rather than one of them: the patient did nothing
  wrong, so the 24-hour window (a rule about the patient changing their mind) must not
  apply to the hospital's decision

Refunds reverse along the rail that paid: Paystack `POST /refund` for card, bank transfer
and USSD, which takes 5–10 working days to land; a wallet-funded booking has no card
behind it and is credited back to the wallet instantly. `executeRefund()` claims the
`payments` row with a guarded `success → refunded` update **before** calling the
processor, so two concurrent cancellations cannot both send money, and puts it back to
`success` if the processor refuses — the money stays owed and the next attempt finds it.

| Field | Value |
|---|---|
| Auth | Patient session (`getServerUser`). The booking's own patient, or their active caretaker via `dependent_links` — the same rule `payments/initialize` uses for who may pay. Whoever may pay may cancel |
| Body | `POST`: `{ reason? }` |
| Returns | `GET`: `{ cancellable, status, refundPct, reason, hoursNotice, windowHours }` · `POST`: `{ success, refund, refunded, hoursNotice, windowHours }` |
| Guards | `status` must be `pending` or `confirmed`, enforced in the `UPDATE` itself rather than by the read before it — which is what makes a double tap refund once |
| CORS | Yes (called cross-origin by the patient app) |

### `PATCH /api/appointments/direct/{id}`
Doctor-side review actions on their own direct bookings — approve/reject/start/complete/
cancel. Cannot reuse `PATCH /api/appointments/[id]`: that route gates every action on
`caller.hospitalId === appt.hospital_id`, which a direct booking's `NULL hospital_id`
never satisfies. Scoped instead by `doctor_user_id === caller's own users.id`, and 404s
for any appointment that isn't a direct booking (`hospital_id IS NOT NULL`).

| Field | Value |
|---|---|
| Auth | `getServerUser()`; caller must be the appointment's `doctor_user_id` |
| Body | `{ action: 'approve' }` \| `{ action: 'reject', reason }` \| `{ action: 'start' }` (home-visit only — virtual consults start via `POST /api/virtual/token`, unchanged) \| `{ action: 'complete', diagnosis?, doctorNotes? }` \| `{ action: 'cancel', reason }` |
| Returns | `{ success: true }` |

Reading a doctor's own direct bookings is a direct RLS-scoped client query, not a route —
`"Doctors can read own direct appointments"` policy (`doctor_user_id = caller`).

`POST /api/virtual/token` and `POST /api/virtual/end` (pre-existing, undocumented here
before now) needed no new routes for direct virtual consults — both already resolved the
caller by looking up the appointment's doctor and checking identity, and now check
`doctor_user_id` first (falling back to the `doctors`-row path for hospital-mediated
appointments), so the same Agora-token flow works for both booking shapes unchanged.
Both gained CORS support in `20260821` (audit alongside the other doctor-consult routes
above) — the doctors/mobile apps call these cross-origin to start/end a video call, which
silently failed in the browser before either route had `OPTIONS`/`AUTH_CORS_HEADERS`.


**Query params:** `q`, `specialtyId`, `visitType` (`virtual` | `home_visit`), and since
2026-12-02 `state` and `city`.

`state`/`city` match if **any** of the doctor's hospitals is there -- a doctor practising in
both Lagos and Ogun appears under either, not neither -- and are compared on a trimmed,
lower-cased value because both columns are free text. The hospital join now also returns
`city`, `state`, `latitude` and `longitude` per hospital, so the client can sort by
distance and filter by LGA: a doctor has no position of their own, theirs is wherever they
practise, and their distance is the nearest of those hospitals.
---

## Dashboard Data

Added to move ~19 `'use client'` dashboard components off a service-role client that was
directly reachable from the browser (`web/src/lib/supabase/admin-client.ts` /
`admin-api.ts`'s `adminDb`) — see `AUDIT-FINDINGS.md` and the git history for the full
incident and the component-by-component migration. Every route below follows the same
shape: `requireRole([...])`, then scope every query by `caller.hospitalId` /
`caller.clinicId` / `caller.doctorId` from the resolved session — never by an ID read
from the request. Full request/response bodies are in each route file; this is a map of
what exists and what replaced what.

| Route | Replaces (`admin-api.ts`) | Notes |
|---|---|---|
| `GET /api/dashboard/bootstrap` | `getHospital`, `getHospitalStats`, `getClinicStats`, `getDoctors`, `getTodayAppointments`, `getDoctorTodayAppointments`, `getAllHospitals`, `getClinicDetail`, `getDoctorProfile` | `AdminContext`'s bootstrap — every dashboard page's initial load. `?hospitalId=` is honoured only for `super_admin` ("switch hospital") |
| `GET /api/patients/[id]` | `getPatientProfile`, `getPatientMedicalHistory` | Staff may view a patient's chart only if that patient has an appointment at the caller's hospital — `patient_medical_history` has no staff-read RLS policy, so this check lives in the route |
| `POST /api/appointments/[id]/vitals` | `updateAppointmentVitals` | `recorded_by_auth_id` comes from the session, not a client-supplied value. Writes to `vitals_audit_log`, not `appointments` (denormalised columns dropped `20260719000004`) — this is the *only* path that has ever actually recorded vitals; the mobile/doctors apps' consult screens previously read/wrote nonexistent `appointments.vitals_*` columns directly, so front-desk-recorded vitals never reached the doctor's view (fixed `20260821`, screens now query `vitals_audit_log` directly for reads and call this route for writes). CORS-enabled (`20260821`) for the same cross-origin reason as `PATCH /api/appointments/[id]` above. **Bug fixed `20260821`:** `handlePOST` called `requireRole([...])` without passing `req`, so it could never see the `Authorization: Bearer` header the doctors/mobile apps actually send cross-origin — silently fell through to cookie auth (never present cross-origin) and would 401 outside same-origin Node testing. Now called `requireRole([...], req)`. **Gated `20260823`:** now requires `status` to be `checked_in` or `in_progress` (fetched alongside `hospital_id`) — server-side backstop for a bug where "Record Vitals" was reachable before check-in from the web dashboard's appointments page and both doctors/mobile `PatientConsultScreen`s (only the mobile front-desk screen was ever correctly gated); those three UI surfaces were also fixed to hide the option pre-check-in, but this is what actually closes the gap for any surface that's missed or stale |
| `GET /api/appointments?from&to` | `getAppointments`, `getClinicAppointments`, `getDoctorAppointments` | Also returns the doctors list in the same response |
| `PATCH /api/appointments/[id]` | `assignDoctorToAppointment`, `markNoShow`, `approveAppointment`, `rejectAppointment`, `checkInAppointment`, `startConsultation`, `endConsultation`, `updateAppointmentStatus` | Action discriminator: `assign_doctor`, `mark_no_show`, `approve`, `reject`, `check_in`, `start_consultation`, `end_consultation`, `set_status` (bare status flip, no transition guard — matches the original `updateAppointmentStatus` exactly, distinct from `check_in`/`end_consultation`'s queue-position logic), `update_consult_notes` (added `20260821`: `{ notes?, diagnosis? }`, doctor-only and only the doctor actually on the appointment — this is the *only* path that has ever actually written `doctor_notes`/`diagnosis`; the mobile and doctors apps previously tried a direct client `.update()`, which silently no-ops — there has never been an RLS `UPDATE` policy on `appointments` for doctors, only `SELECT`), `ring` (added `20260821`: no body — doctor or front_desk/admin calls a `checked_in`/`in_progress` patient in, any time, not gated to being exactly next; a doctor caller may only ring their own patient; sends a `queue_ring`-type push naming the doctor via `notifyPatient`). `assign_doctor` also checks the doctor's `users.active_hospital_id` (added `20260820`) — a doctor linked to multiple hospitals can only be assigned patients at whichever one is currently active for them (falls back to their earliest-linked hospital if they've never touched the doctors app's hospital switcher); staff at a hospital that isn't currently active for that doctor get a validation error even though the `doctors` row itself is still `is_active=true`; also resets `queue_rank_override` to `null` on reassignment (`20260821`) so a manually-reordered patient starts fresh FIFO in the new doctor's queue rather than keeping a rank meaningless outside their old cohort. `start_consultation` also fires a one-time `queue_next_alert` push (added `20260821`) to whoever is now `checked_in` at `queue_position=2` for that doctor+day — guarded by `next_up_alert_sent_at` so it doesn't repeat on later queue touches. Now CORS-enabled (`20260821`) — the doctors/mobile apps call `start_consultation`/`end_consultation`/`update_consult_notes`/`ring` cross-origin, which silently failed in the browser (blocked preflight, no error surfaced to the app) until this route gained `OPTIONS`/`AUTH_CORS_HEADERS` |
| `GET/POST /api/appointments/[id]/queue-position` | *(new)* | Manual queue reordering (added `20260821`), backed by `move_appointment_in_queue()` — see `Queue-Database-Schema.md`. Dual auth: tries staff (`requireRole`, hospital-scoped, any direction, `checked_in` only) first, falls back to the patient themselves (`getServerUser` + `patient_id` match, `checked_in` only, **`newPosition` must be greater than their current position** — never lets a patient jump ahead, only step back). `GET` returns `{ currentPosition, minPosition, maxPosition, estimatedWait, status }` (last two added `20260823`, for the patient app's live queue card — `status` lets the client distinguish `in_progress` (show "being seen now", no reorder UI) from `checked_in`) bounding the appointment's own urgency tier (emergency vs. everything else) — no other patient's identity is ever exposed. Status check loosened `20260823` from `checked_in`-only to `checked_in`/`in_progress` for `GET` (an in-progress patient's card still needs data; `POST`/the move itself still requires `checked_in`). `POST` body `{ newPosition }` → `{ success: true }`. CORS-enabled (called cross-origin by all three apps: web patient flow doesn't use it, but doctors/mobile front desk and mobile patient both do) |
| `GET /api/appointments/queue` | `getQueueForToday` | Today's physical queue (scheduled today OR checked in today) |
| `GET /api/appointments/stats?from&to` | `getRangeStats`, `getClinicRangeStats` | |
| `GET/PATCH /api/doctors/me` | `getDoctorAvgConsultDuration`, `setDoctorAvailability` | Doctor self-service, keyed on `caller.doctorId`. `GET` gained optional `?from&to&hospitalId` (added `20260821`, all backward-compatible no-ops when omitted) for the dashboard's date-range + hospital-affiliation filters — `hospitalId` is resolved against the caller's OWN `doctors` rows only (any `is_active` state, not just their currently-active one), never a client-trusted doctor id. Response gained `avgRatingOutOf10` (stored 1–5 `reviews.rating`, averaged over the range and doctor-row, then ×2 to 2dp — display-only rescale for this one dashboard stat, the underlying 1–5 star submission UI elsewhere is unchanged), `reviewCount`, `total`, `completed` |
| `GET /api/doctors/me/hospitals` | *(new)* | Added `20260821` for the dashboard's hospital-affiliation filter — every hospital the caller has EVER been linked to as a doctor, active or detached, unlike every other doctor-facing hospital list in the app (which filters to `is_active=true`). Returns `{ hospitals: [{ hospitalId, hospitalName, isActive }] }` |
| `GET /api/doctors/unassigned` | `getUnassignedDoctors` | |
| `GET/PATCH/DELETE /api/clinics/[clinicId]` | `getClinicDetail`, `getClinicDoctors`, `getClinicStaff`, `getClinicAppointments`, `getClinicRangeStats`, `getClinicHours`, `getHospitalHours`, `updateClinic`, `toggleClinicActive`, `setEmergencyClinic`/`clearEmergencyClinic`, `updateClinicHours`/`clearClinicHours`, `deleteClinic` | `DELETE` is `super_admin`/`hospital_admin` only — deliberately excludes `clinic_admin` (the original had no check at all); flagged for product confirmation. `GET`'s `stats` gained `avgWaitMinutes`/`avgConsultMinutes` (`20260823`) — computed from the SAME already-fetched, `orFilter`-scoped appointments list used for the `total`/`completed`/`cancelled` counts (added `waiting_time_secs` to that select; no new query), powering the clinic detail page's two new Overview stat cards. `PATCH`'s `update` action gained `min_age`/`max_age`/`gender_restriction` (`20260826`, all optional, `null` clears) — validated here (non-negative integers, `min_age <= max_age`, gender in `('male','female')`) but the actual booking-time enforcement is the `check_clinic_booking_eligibility` DB trigger, not this route, since most bookings never go through it (see `Queue-Database-Schema.md`). Unlike the vitals route above, `requireRole` here still isn't passed `req` — left as-is, this route has no real cross-origin caller (web dashboard only) |
| `POST /api/clinics/[clinicId]/doctors`, `DELETE .../doctors/[doctorId]` | `assignDoctorToClinic`, `createClinicDoctor`, `removeDoctorFromClinic` | |
| `GET/POST /api/hospitals/[id]/settings` | `getHospitalSettings`, `updateHospitalSettings`, `getHospitalHours`, `updateHospitalHours` | `super_admin`/`hospital_admin` only |
| `GET /api/hospitals/[id]/activity` | `getRecentActivity` | Dashboard notification bell |
| `POST /api/hospitals/[id]/specialties`, `DELETE .../specialties/[specialtyId]` | `addHospitalSpecialty`, `removeHospitalSpecialty` | |
| `GET/POST /api/services`, `PATCH/DELETE /api/services/[serviceId]` | `getHospitalServices`, `getRegisteredSpecialties`, `createService`, `updateService`, `toggleServiceActive`, `deleteService` | |
| `GET /api/schedule?weekStart&doctorId&clinicId` | `getWeekAppointments`, `getHospitalHours`, `getClinicHours` | A `doctor` caller is forced onto their own `doctorId` regardless of the query param |

`getAllSpecialties` was **not** given a route — `specialties` has a public RLS read
policy, so the pages that listed all specialties (doctor add form, services page)
fetch it via the caller's own anon-key client instead.

---

## Client-side gotcha: `Alert.alert` is a no-op on web *(found/fixed `20260821`)*

Not an API change, but worth recording next to the CORS notes above since it's the same
species of bug — something that silently does nothing in the browser with zero error
surfaced. `react-native-web`'s `Alert` polyfill (`node_modules/react-native-web/dist/
exports/Alert/index.js`) is `class Alert { static alert() {} }` — a complete no-op. Both
`mobile/` and `doctors/` are tested in-browser (Expo web), so every confirmation dialog
*and* every error/success message routed through `Alert.alert` (77 call sites across 25
files in both apps) silently did nothing on web: buttons whose only effect lived inside an
`onPress` nested in the never-rendered dialog (e.g. a "Withdraw booking" cancel flow, or a
referral's "Done" → `navigation.goBack()`) appeared completely broken, even though native
(iOS/Android) was unaffected. Fixed with a real replacement, not a native-only workaround:
`mobile/contexts/AlertContext.tsx` and `doctors/contexts/AlertContext.tsx` (identical,
theme-aware, `Modal`-based, supports the same `(title, message?, buttons?)` signature
including multi-button cases like a 1–5 star rating prompt), each mounted once via
`<AlertProvider>` at the app root inside `ThemeProvider`. Every file that imported `Alert`
from `'react-native'` now imports it from the local `contexts/AlertContext` module instead.

## Client-side gotcha: React Native's `Modal` breaks on web when more than one instance exists *(found/fixed `20260823`)*

Found while building the patient app's "ring" alert (`mobile/components/RingOverlay.tsx`,
triggered by the `ring` PATCH action above). Two distinct, confirmed-live symptoms from the
same root cause — `react-native-web`'s `<Modal>` doesn't cleanly support more than one
concurrent instance in the component tree:

1. **Buried, unclickable content.** `mobile/components/QueuePositionPicker.tsx`'s move
   confirmation used to call `Alert.alert(...)` for the "are you sure" step. Since
   `AlertContext`'s own `<Modal>` is mounted once at the app root (always present, just
   `visible={false}` when idle), and `QueuePositionPicker` is itself a second, on-demand
   `<Modal>`, the confirmation rendered *underneath* the picker's own overlay — invisible
   and unclickable, confirmed via a headless-browser click that silently hit the wrong
   element. Fixed by replacing the `Alert.alert` step with an inline confirmation view
   inside the same modal — no second `Modal` instance at all.
2. **Present in the DOM, invisible to text/accessibility extraction.** `RingOverlay`
   originally also used `<Modal>`. With `AlertContext`'s modal *and* this one both mounted,
   the overlay's content was confirmed present in the raw DOM (`aria-modal="true"`, correct
   text) and visually painted (React Native's `position:fixed` escapes a zero-size flow
   parent), but excluded from `document.body.innerText` and similar text-extraction —
   traced to a zero-height wrapper `<div>` react-native-web's `Modal` leaves in the tree
   under these conditions. Fixed by not using `<Modal>` at all: `RingOverlay` is a plain
   `View` with `position:'absolute', top/left/right/bottom: 0`, rendered directly inside
   `HomeScreen.tsx`'s root `<SafeAreaView>` (not inside `LiveQueueCard`, which is nested
   several levels deep — React Native's `position:'absolute'` is scoped to the nearest
   ancestor View, which is *every* View by RN's own default of `position:'relative'`, so an
   absolutely-positioned overlay mounted deep in a card only covers that card's box, not
   the screen; it has to be rendered near the screen root to actually cover the screen).

Net effect: any *second* concurrently-open `<Modal>` (including `AlertContext`'s
always-mounted-but-invisible one) is a known risk on web. Prefer a plain absolutely/fixed
positioned `View` rendered near the screen root for anything that must reliably overlay
the whole screen, and inline confirmation state over a nested `Alert.alert` for anything
opened from inside an already-open custom modal.

## Client-side gotcha: `supabase_realtime` publication was missing almost every table *(found/fixed `20260823`)*

Also found while building the ring alert — its realtime subscription never fired even
after every RLS/auth check passed. `ALTER PUBLICATION supabase_realtime ADD TABLE ...`
had only ever been run for `transport_patient_location`; every other
`.channel(...).on('postgres_changes', ...)` subscription in the codebase — 8 across
`appointments` alone (both doctor queue screens, front desk, staff appointments, three
web dashboard pages), plus one each for `virtual_sessions`, `transport_requests`, and
`ambulance_current_location` — had been silently inert since written: no error, the
subscription just never received an event, because Postgres was never publishing changes
on these tables at all (independent of and upstream of RLS). Fixed in
`supabase/migrations/20260823000003_realtime_publication_fix.sql`, adding all five missing
tables (plus `notifications` for the ring alert itself) to the publication. Confirmed via a
direct query against the live publication before writing the fix, not guessed — any new
`postgres_changes` subscription on a table not already in this list needs the same
migration pattern.

---

## Super Admin

### `GET /api/super-admin/analytics`
Returns aggregate platform analytics — no patient PHI. Per-hospital counts only.

| Field | Value |
|---|---|
| Auth | `requireRole(['super_admin'])` |

**Returns:**
```json
{
  "month": "2026-07",
  "hospitals": [
    {
      "id": "uuid",
      "name": "string",
      "city": "string",
      "state": "string",
      "type": "string | null",
      "is_verified": "boolean",
      "joined": "timestamptz",
      "monthly_bookings": 42,
      "total_completed": 310,
      "active_doctors": 5
    }
  ],
  "totals": {
    "hospitals": 12,
    "verified": 8,
    "monthly_bookings": 540,
    "total_completed": 4200,
    "active_doctors": 61
  }
}
```

---

## Error Response Format

All routes return errors in this shape:

```json
{ "error": "Human-readable message" }
```

Common status codes:

| Code | Meaning |
|---|---|
| 400 | Validation error or Supabase write error |
| 401 | Not authenticated |
| 403 | Authenticated but wrong role, or plan limit reached |
| 404 | Resource not found |
| 500 | Unexpected server error |

---

## Care progress sharing & caregivers *(Nov 2026)*

Patient-authed (`getServerUser`), not `requireRole` — both parties are patients and no staff
role is involved. All five routes are called cross-origin by the Expo apps, so each exports
`OPTIONS` and sets `AUTH_CORS_HEADERS`: a preflight that comes back without them fails the
real request before it is sent, and the app sees a bare "Failed to fetch" with no status and
no server log.

| Route | Method | Notes |
|---|---|---|
| `/api/care-shares` | GET | Every share the caller is on, either direction, with `otherName` / `otherCode` / `incoming` so one list shape serves both sides. A share past its `expires_at` is reported as `expired` even if the column still says `active`, so the list cannot disagree with `shared_with_me()`, which is the actual access decision |
| `/api/care-shares` | POST | `{ code, scope, relation?, days?, note? }`. Resolves `users.patient_code`, rate-limited 10/hour, capped at `MAX_ACTIVE_SHARES` (10) live shares — past that somebody has stopped choosing recipients and started publishing. Creates `pending` and notifies the recipient in-app |
| `/api/care-shares/lookup` | GET | `?code=XXXXXX` → `{ id, name, code }` and nothing else. Exists separately from POST so the patient confirms **whose** account it is before sharing a health record with a mistyped code. Rate-limited 30/hour |
| `/api/care-shares/[id]` | PATCH | `{ action: accept \| decline \| revoke \| scope \| renew, scope?, days? }`. One route for every state change, because each has to answer "which side is the caller" first and five routes means five chances to answer differently. The matrix is `lib/care-shares`' `mayAct`, testable without a request. Returns **404, not 403**, to an uninvolved caller: confirming the share id exists is itself a disclosure |
| `/api/caregiver/register` | GET, POST | `{ kind?, qualification? }` → a `caregiver_code`. POST on an existing row returns it (and reactivates), because the app calls this on first entry into caregiver mode and a 409 there is an error screen for somebody already registered. **Leaves `verification` at `unverified`** — nothing here checks a licence, and the client-facing screens say so |
| `/api/caregiver/clients` | GET | `?as=client` flips the direction: my clients as a caregiver, or my caregivers as a patient. One route, because it is one relationship read from two ends. Carries `caregiverVerification` and `caregiverQualification` through so the client's screen can say "not verified by Queue" rather than presenting an unchecked stranger as vetted |
| `/api/caregiver/clients` | POST | `{ code, as, scope?, relationship?, note? }`. `as` is **checked against who the caller actually is** — claiming to be a caregiver does not make you one. A caregiver inviting themselves gets `monitor` whatever they asked for; only the client can grant `monitor_record`, which writes into a medical record. Rate-limited 20/hour, capped at 20 clients |
| `/api/caregiver/clients/[id]` | PATCH | `{ action: accept \| decline \| end \| scope, scope? }`. The **invited** side accepts; either side ends; only the client sets the scope — `lib/caregiver-assignments`' `mayActOnAssignment`. 404 to an uninvolved caller, for the same reason as above |

## Appointment reminders *(Nov 2026)*

| Route | Method | Notes |
|---|---|---|
| `/api/cron/appointment-reminders` | GET, POST | `Authorization: Bearer $CRON_SECRET`, **fails closed when unset**. Hourly. Calls `due_appointment_reminders()`, delivers via `notifyPatient` (which fans out to an active caretaker **and** any active caregiver), then writes the `appointment_reminders` ledger row **after** the attempt, so a crash retries rather than recording a send that never happened. `critical: true` on `day_of` only — SMS fallback matters most on the morning of, and over a third of Nigerian mobile subscribers are still on 2G where a data push may never land. Also expires stale `care_progress_shares` on the same tick, as housekeeping: `shared_with_me()` already refuses them, so access is correct even if this never runs |

Before this existed the app sent **no appointment reminder at all**: a booking made three
weeks out was confirmed once and never mentioned again until the patient either turned up or
did not. The cadence is two days before, the day before, and the morning of; a booking made
inside that window simply gets the ones that are left rather than a burst of catch-up
messages.

The patient's answer is written straight to `appointment_responses` by the app, not through a
route: the RLS policy already expresses the whole rule (the caller's own upcoming,
non-terminal appointment) and triggers stamp the responder and denormalise the latest answer
onto the appointment, so there is nothing left for a server route to decide.
