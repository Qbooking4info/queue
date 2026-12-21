# Queue — Database Schema
**Updated:** October 2026 · Supabase / PostgreSQL · RLS enabled on all tables

---

## Core Tables

### `users`
Patient and staff profiles. One row per registered account. Most field edits go through
service-role API routes, but three onboarding flows (`/register`, `/staff/accept`, the
`doctors/` app's sign-up) do a direct client-side insert/upsert of their own row — so
`authenticated` keeps a narrow, explicit self-service `INSERT`/`UPDATE` column allowlist
(`full_name`, `first_name`, `middle_name`, `last_name`, `phone`, `date_of_birth`, `gender`,
`blood_group`, `address`, `city`, `state`, `country`, `avatar_url`, `active_hospital_id`,
plus `auth_id`/`email` — the latter two pinned by RLS `WITH CHECK` to the caller's own
session, never freely settable) rather than the unrestricted table-level grant Supabase
creates by default. `anon` has neither. See migrations `20260816000002` and
`20261218000001`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `auth_id` | uuid | yes | Supabase Auth UID — unique |
| `email` | text | no | |
| `full_name` | text | no | Display name. Still what every screen, export and notification reads; the apps write it alongside the three parts below |
| `first_name` | text | yes | Given name (`20261218000001`). Registration collects it; older rows backfilled from `full_name` |
| `middle_name` | text | yes | Optional middle name(s); NULL when not given |
| `last_name` | text | yes | Surname — what staff search and sort by. Indexed on `lower(last_name)` |
| `phone` | text | yes | |
| `patient_number` | text | yes | Auto-generated ref e.g. `QUE-00123` |
| `date_of_birth` | date | yes | |
| `gender` | text | yes | |
| `blood_group` | text | yes | |
| `address` | text | yes | |
| `city` | text | yes | |
| `state` | text | yes | |
| `country` | text | yes | |
| `avatar_url` | text | yes | |
| `is_verified` | boolean | yes | |
| `is_super_admin` | boolean | yes | Platform-wide admin flag |
| `active_hospital_id` | uuid | yes | FK → hospitals. Added Aug 2026. Disambiguates which of a doctor's linked `doctors` rows (see below) is "current" when they have more than one; ignored for patients. Self-service update is RLS-gated to hospitals the caller actually has an active `doctors` row at |
| `doctor_code` | text | no | Unique, auto-generated (`generate_doctor_code()`, `20260821000001`). A short (6-char, unambiguous-alphabet) human-typeable ID — what `POST /api/doctors/link` actually looks up, replacing the raw `id` UUID doctors used to have to copy-paste. Every user gets one (not just doctors — no reliable INSERT-time signal for "is a doctor" yet), system-generated only, never client-writable |
| `patient_code` | text | no | Unique, auto-generated (`generate_patient_code()`, `20260827000001`) — same shape as `doctor_code`, kept as a separate column/concept on purpose. What `POST /api/dependents/link` looks up to link a caretaker to a dependent's own real account |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

---

### `hospitals`
One row per registered hospital or clinic group.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `name` | text | no | |
| `slug` | text | no | URL-safe identifier |
| `address` | text | no | |
| `city` | text | no | |
| `state` | text | no | |
| `country` | text | yes | |
| `phone` | text | yes | |
| `whatsapp` | text | yes | |
| `email` | text | yes | |
| `type` | text | yes | e.g. `General`, `Specialist`, `Teaching` |
| `description` | text | yes | |
| `registration_number` | text | yes | CAC / MDCN registration |
| `mdcn_accreditation` | text | yes | |
| `clinic_model` | text | yes | `single` or `multi` |
| `emr_system` | text | yes | |
| `lat` | float8 | yes | Legacy coordinates |
| `lng` | float8 | yes | Legacy coordinates |
| `latitude` | float8 | yes | GPS — added July 2026 |
| `longitude` | float8 | yes | GPS — added July 2026 |
| `logo_url` | text | yes | |
| `cover_url` | text | yes | |
| `accepts_virtual` | boolean | yes | |
| `emergency_hours` | boolean | yes | 24/7 emergency flag |
| `approval_mode` | text | yes | `auto` or `manual` |
| `requires_referral` | boolean | yes | |
| `daily_booking_limit` | integer | yes | null = unlimited; emergency exempt |
| `opd_fee` | integer | yes | In ₦ |
| `ownership` | text | yes | Who runs it, per the FMoH Health Facility Registry vocabulary: `private`, `company`, `school`, `federal`, `state`, `lga`, `military`, `mission`, `ngo`. Constrained by `hospitals_ownership_check`; widened from five values by `20261219000001`. Mirrored in `packages/shared/lib/hospitalOwnership.ts` |
| `owner_name` | text | yes | Proprietor (`20261219000001`). Optional, and never stored for a government facility |
| `owner_phone` | text | yes | Proprietor contact. Optional |
| `owner_email` | text | yes | Proprietor contact. Optional |
| `sms_reminder` | boolean | yes | |
| `email_reminder` | boolean | yes | |
| `avg_rating` | float8 | yes | Denormalised from reviews |
| `review_count` | integer | yes | |
| `total_bookings` | integer | yes | |
| `is_active` | boolean | yes | |
| `is_verified` | boolean | yes | |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

---

### `appointments`
Core booking record — one row per appointment.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `booking_ref` | text | no | e.g. `QUE-A12345`, `WLK-123456`, `DIR-A1B2C3D4` |
| `hospital_id` | uuid | **yes** | FK → hospitals. NULL for a direct (hospital-less) booking — see `doctor_user_id` below. Since `20260817000001` |
| `patient_id` | uuid | yes | FK → users; null = unregistered walk-in |
| `doctor_id` | uuid | yes | FK → doctors. NULL for a direct booking (mutually exclusive with `doctor_user_id` — see `appointments_booking_shape_check`) |
| `doctor_user_id` | uuid | yes | FK → users. Set only for a direct booking, where the doctor may have zero hospital-scoped `doctors` rows to reference (a fully independent doctor). Never set alongside `doctor_id`/`hospital_id`. Since `20260817000001` |
| `clinic_id` | uuid | yes | FK → hospital_clinics |
| `dependent_id` | uuid | yes | FK → dependents |
| `slot_id` | uuid | yes | FK → time_slots |
| `service_id` | uuid | yes | FK → services |
| `appointment_date` | date | no | |
| `start_time` | time | no | |
| `type` | text | no | `in-person`, `virtual`, or `home_visit` (direct bookings only, since `20260817000001`) |
| `status` | text | no | See status values below |
| `booking_mode` | text | yes | `doctor`, `hospital`, `walkin`, `referral`, `direct` (direct-to-doctor booking, since `20260817000001`), `staff_follow_up` (the doctor's follow-up button), `staff` (hospital or doctor booking a date for a patient by Patient ID, via `POST /api/appointments/for-patient`) |
| `home_visit_address` | text | yes | Patient-provided address for a `type = 'home_visit'` direct booking. Since `20260817000001` |
| `approval_status` | text | yes | `pending_review`, `approved`, `auto_approved`, `rejected` |
| `urgency` | text | yes | `routine` or `emergency` |
| `reason` | text | yes | Patient-provided reason |
| `symptom_description` | text | yes | |
| `approval_note` | text | yes | Admin note on approve/reject |
| `diagnosis` | text | yes | Doctor-filled post-consult |
| `doctor_notes` | text | yes | |
| `prescription_url` | text | yes | |
| `queue_position` | integer | yes | Set only by `renumber_doctor_queue()` (trigger-driven, see below) — app code must not write this directly; it's recomputed for the whole doctor+day queue on every relevant change, not assigned per-row |
| `estimated_wait` | integer | yes | Minutes. Set alongside `queue_position` by the same trigger |
| `queue_rank_override` | numeric | yes | Manual reorder key (added `20260821000003`) — `renumber_doctor_queue()` orders by `COALESCE(queue_rank_override, extract(epoch from checked_in_at))`, so a manual move (patient self-delay, front-desk Move) survives future renumbers. Set only by `move_appointment_in_queue()`, itself only callable from the service-role `POST /api/appointments/[id]/queue-position` route — never written directly by app code |
| `next_up_alert_sent_at` | timestamptz | yes | One-shot guard (added `20260821000003`) for the "you're next, get ready" push — set the first time a `checked_in` row at `queue_position=2` is alerted (fired from `start_consultation`), so it doesn't repeat on every later queue touch while still at position 2 |
| `left_queue_at` | timestamptz | yes | Set when the patient is sent out of the waiting room mid-visit — laboratory, imaging, pharmacy (added `20261031000001`, written by `PATCH /api/appointments/[id]` `leave_queue`). Informational only: the queue entry is **not** suspended while they are away |
| `left_queue_reason` | text | yes | Where they were sent (added `20261031000001`), so the front desk can account for who is missing from the waiting room |
| `requeued_at` | timestamptz | yes | When the patient re-entered the queue after leaving it (added `20261031000001`, written only by `return_to_queue()`). **Replaces `checked_in_at` as the FIFO ordering key while set** — without it a patient back from the lab at 14:10 who checked in at 08:00 is ranked ahead of everyone who arrived in between, the most visible unfairness the queue can produce. Stamped `now() - app_config.lab_return_credit_minutes` so the patient is not demoted to the very back for the laboratory's slowness |
| `requeue_count` | smallint | no (0) | How many times this visit has re-entered the queue (added `20261031000001`) — a visit bouncing repeatedly between clinic and laboratory is the escalation signal a front desk needs |
| `check_in_date` | date | yes | |
| `checked_in_at` | timestamptz | yes | Exact moment a row entered `checked_in`/`in_progress`, set once by the `set_checked_in_at` trigger (never overwritten on a later touch, e.g. `assign_doctor`). Queue order is `emergency DESC, COALESCE(queue_rank_override, checked_in_at) ASC` (since `20260821000003`) — this is what actually determines queue position, not arrival order into the code path |
| `consult_started_at` | timestamptz | yes | |
| `consult_ended_at` | timestamptz | yes | |
| `consult_duration_secs` | integer | yes | **Generated column** (`round(extract(epoch from consult_ended_at - consult_started_at))`) — cannot be set directly; UPDATE errors with `428C9` if attempted. To close out a consult with an unknown/not-meaningfully-measurable duration, set `consult_ended_at` rather than trying to null this out. Feeds `renumber_doctor_queue()`'s live wait estimate and `GET /api/appointments/stats`'s "Avg Consultation Time" (hospital/clinic/per-doctor, date-range scoped) |
| `waiting_time_secs` | integer | yes | **Generated column**, same shape as `consult_duration_secs` (`round(extract(epoch from consult_started_at - checked_in_at))`) — check-in to being seen, not check-in to booked appointment time. NULL for any row from before `checked_in_at` existed (20260805000001) or that skipped check-in entirely. Feeds `GET /api/appointments/stats`'s "Avg Wait Time" (same scoping as above) |
| `vitals_weight_kg` | float8 | yes | |
| `vitals_height_cm` | float8 | yes | |
| `vitals_bp_systolic` | integer | yes | |
| `vitals_bp_diastolic` | integer | yes | |
| `vitals_blood_sugar` | float8 | yes | mg/dL |
| `vitals_bmi` | float8 | yes | Calculated on save |
| `vitals_recorded_at` | timestamptz | yes | |
| `walkin_patient_name` | text | yes | Unregistered walk-in only |
| `walkin_patient_phone` | text | yes | |
| `booked_by_staff_id` | uuid | yes | FK → **users** (confirmed live via a `PGRST201` ambiguous-embed error — this doc previously said clinic_admins, which is wrong; no migration in this repo creates this column or constraint, so it was added directly to prod outside tracked migrations). Any `appointments` query embedding `users(...)` without disambiguating (`users!appointments_patient_id_fkey(...)`) is rejected outright by PostgREST because of this second FK — check any new bare `users(...)` embed on this table for the same failure |
| `assigned_doctor_id` | uuid | yes | Staff-reassigned doctor |
| `referred_by_doctor_id` | uuid | yes | FK → doctors. Set when `booking_mode = 'referral'` — the doctor who referred this patient, at whatever hospital they belong to (not this appointment's `hospital_id`, which is the *receiving* hospital) |
| `referring_hospital_id` | uuid | yes | FK → hospitals. Denormalised from `referred_by_doctor_id`'s hospital at referral time, so the referring hospital's name still displays correctly even if that doctor later moves hospitals or is deactivated |
| `referring_clinic_id` | uuid | yes | FK → hospital_clinics. Denormalised from `referred_by_doctor_id`'s clinic at referral time — set for both same-hospital clinic-to-clinic transfers and cross-hospital referrals where the referring doctor belongs to a clinic |
| `referral_reason` | text | yes | Doctor-provided reason for the referral, shown to the receiving hospital separately from `reason`/`symptom_description` |
| `refund_pct` | integer | yes | 0, 50, or 100 |
| `cancellation_reason` | text | yes | |
| `cancelled_at` | timestamptz | yes | |
| `no_show_at` | timestamptz | yes | Set when status transitions to `no_show`, manually (staff) or automatically (`process_missed_appointments` cron, 2+ days past `appointment_date` with no completion) |
| `reschedule_deadline` | timestamptz | yes | Set alongside `no_show_at` — informational free-reschedule window (48h), shown to staff; not itself enforced anywhere. The actual reschedule cap is `reschedule_count` below |
| `rescheduled_from` | uuid | yes | Self-FK → appointments. Set on the *new* row created by a reschedule; the original row gets `status = 'cancelled'` (or is left as-is if it's already terminal, e.g. `no_show`) |
| `reschedule_count` | integer | no | 0 = original booking, 1 = this row is itself the result of one reschedule. `enforce_reschedule_limit` trigger rejects inserting a reschedule (`rescheduled_from` set) of a row where this is already ≥ 1 — one free reschedule per booking chain, enforced at INSERT time regardless of caller |
| `reminder_sent_24h` | boolean | yes | |
| `reminder_sent_1h` | boolean | yes | |
| `emr_record_id` | text | yes | |
| `emr_synced` | boolean | yes | |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

**Status values:** `pending` → `confirmed` → `checked_in` → `in_progress` → `completed` | `cancelled` | `no_show`

**`appointments_booking_shape_check`** (CHECK constraint, since `20260817000001`): exactly one of two shapes per row —
`hospital_id NOT NULL AND doctor_user_id NULL` (hospital-mediated — `doctor_id` may still be NULL here,
assigned later at check-in via `PATCH /api/appointments/[id]`'s `assign_doctor` action; the first version
of this constraint wrongly required `doctor_id NOT NULL` too and failed against live rows) or
`hospital_id NULL AND doctor_id NULL AND doctor_user_id NOT NULL` (direct booking). Keeps every existing
`hospital_id`/`doctor_id`-keyed query correctly blind to direct bookings — they just don't match.

**DB Triggers:**
- `appointment_status_guard` — blocks status changes FROM `completed`, `cancelled`, or `no_show`
- `enforce_plan_booking_limit` — blocks INSERT if hospital has reached plan's `max_monthly_bookings`. No-ops for a direct booking (`hospital_id IS NULL` never matches a plan) — direct bookings are never subject to a hospital's monthly cap
- `enforce_no_duplicate_active_booking` — blocks INSERT of a second active (non-`emergency`) booking for the same patient/dependent at the same hospital (or same clinic, for `multi` clinic_model hospitals). For a direct booking (`hospital_id IS NULL`), dedupes on `doctor_user_id` instead, since `NULL = NULL` never matches in SQL and the hospital-keyed path would otherwise silently never catch a duplicate direct booking (since `20260817000001`)
- `enforce_reschedule_limit` — blocks INSERT of a reschedule (`rescheduled_from` set) whose original already has `reschedule_count >= 1`; otherwise sets `NEW.reschedule_count = original.reschedule_count + 1`
- `set_checked_in_at` (BEFORE INSERT OR UPDATE) — stamps `checked_in_at = now()` the first time status enters `checked_in`/`in_progress`; never overwrites an existing value
- `renumber_queue_after_change` (AFTER INSERT OR UPDATE OF `status`, `doctor_id`, `assigned_doctor_id`, `urgency`, `checked_in_at`, `queue_rank_override`, `requeued_at`) — calls `renumber_doctor_queue()` for every doctor+day a row's change could affect (its current doctor(s), and on UPDATE, whichever it previously belonged to if that changed). Deliberately scoped to those specific columns: `renumber_doctor_queue()`'s own UPDATE only touches `queue_position`/`estimated_wait`, which aren't in that list, so its writes don't re-fire this trigger — omitting that scoping would recurse.

`renumber_doctor_queue(hospital_id, doctor_id, check_in_date)` (function, `SECURITY DEFINER`) — takes `pg_advisory_xact_lock` on `(doctor_id, check_in_date)` first, so two concurrent callers for the same doctor+day serialize instead of both reading the same "0 others ahead" state (this is what previously let two check-ins both land on `queue_position = 1`). Then renumbers *every* `checked_in`/`in_progress` row for that doctor+day via `ROW_NUMBER() OVER (ORDER BY (urgency = 'emergency') DESC, COALESCE(queue_rank_override, extract(epoch from checked_in_at)) ASC NULLS LAST, created_at, id)` (the `queue_rank_override` fallback added `20260821000003`; `COALESCE(requeued_at, checked_in_at)` since `20261031000001`) and recomputes `estimated_wait`. Since `20261031000001` the estimate is `greatest(median clinic wait, (position-1) × median consult)` where the consult median covers **finished** consults only (`consult_ended_at IS NOT NULL`) rather than everything under four hours — the old ceiling was reaching for unended consults, a data defect, but also discarded every genuinely long consultation and so biased the estimate optimistic on exactly the busy days; and the clinic wait median is conditioned on **this weekday and hour ±1** when at least 20 comparable visits exist, falling back to the unconditioned median otherwise. Renumbering the whole set (not just assigning a slot to whoever just joined) also means a departure (complete/cancel/no-show) closes the gap for everyone behind them, not just arrivals getting a fresh count.

`move_appointment_in_queue(p_appointment_id, p_new_position)` (function, `SECURITY DEFINER`, added `20260821000003`, revoked from `authenticated`) — manually repositions a single `checked_in` appointment within its own doctor+day queue, called only from `POST /api/appointments/[id]/queue-position` (staff: any direction; patient: own appointment, later-only, enforced by the route not the function). Takes the same advisory lock as `renumber_doctor_queue` (re-entrant, safe since this function calls that one at the end). Translates the requested *global* position into an index within the appointment's own urgency tier (emergency vs. everything else — the same two-tier split `renumber_doctor_queue`'s `ORDER BY` uses, not a three-way split by the literal `urgency` string), computes a new `queue_rank_override` as the midpoint between whichever two ranks will end up adjacent (fractional/gap ranking, the same technique as Trello/Jira card ordering — avoids rewriting every row on each move), and calls `renumber_doctor_queue()` to refresh integer positions immediately.

`return_to_queue(p_appointment_id)` (function, `SECURITY DEFINER`, added `20261031000001`, revoked from `public`/`anon`/`authenticated`) — brings a `checked_in` patient back into the queue after a laboratory or imaging detour. Stamps `requeued_at = now() - app_config.lab_return_credit_minutes` (default 30; a starting position, **not** an evidence-based one — no published source describes how returning patients should be ordered), increments `requeue_count`, clears `left_queue_at` and any stale `queue_rank_override` from before the patient left, then calls `renumber_doctor_queue()`. Called only from `PATCH /api/appointments/[id]` `return_to_queue`.

**pg_cron jobs:**
- `process-missed-appointments` (`process_missed_appointments()`, daily 03:00 UTC) — 1 day past `appointment_date` with no completion: in-app "want to reschedule?" notification (`type: 'reschedule_prompt'`). 2+ days past: auto-transitions `pending`/`confirmed`/`checked_in` → `no_show` and notifies (`type: 'no_show'`). In-app only — no `pg_net`/`http` extension is installed in this project, so it can't call the Expo push endpoint the way `notifyPatient()` (web) does. Also sweeps stale check-ins independent of `appointment_date`, keyed off `check_in_date` instead (check-in is a real-time event, so "still open past the calendar day it happened" needs no grace period): `checked_in` rows past that day with no `consult_started_at` → `no_show` + notified (they physically showed up but were never seen); `in_progress` rows past that day → `completed` with `consult_ended_at` set (no notification — a routine completion isn't actionable for the patient the way a no-show is). Added after a live incident where `checkInAppointment()` checking a future-dated booking in today (by design, so a walk-in for a different day still joins today's queue) left it invisible to every current-day queue view and blocking new bookings for that patient via `enforce_no_duplicate_active_booking`.

---

### `vitals_audit_log` *(added July 2026)*
Immutable record of every vitals save. One row per save event.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (CASCADE DELETE) |
| `recorded_by_auth_id` | uuid | yes | Supabase Auth UID of the staff member |
| `recorded_at` | timestamptz | no | Default: `now()` |
| `weight_kg` | float8 | yes | |
| `height_cm` | float8 | yes | |
| `bp_systolic` | integer | yes | |
| `bp_diastolic` | integer | yes | |
| `blood_sugar` | float8 | yes | mg/dL |
| `bmi` | float8 | yes | Calculated at write time |

**Index:** `(appointment_id, recorded_at DESC)`  
**RLS:** Enabled; writes are service-role only. Two SELECT policies (verified directly
against production 2026-07-26, applied outside the tracked migration history — see
`Queue-RLS-Policies.md`): the treating doctor, and front-desk staff scoped to their
hospital via `clinic_admins`.

---

### `counter_reconciliation_log` *(added July 2026)*
Logs `hospitals`/`doctors` denormalised counter values that were wrong, immediately
before `recompute_denormalised_counters()` (scheduled nightly at 02:00 UTC via
`pg_cron`) overwrites them — so drift is visible instead of silently self-healing.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `ran_at` | timestamptz | no | Default: `now()` |
| `entity_type` | text | no | `'hospital'` or `'doctor'` |
| `entity_id` | uuid | no | |
| `column_name` | text | no | e.g. `avg_rating`, `total_bookings` |
| `old_value` | text | yes | |
| `new_value` | text | yes | |

**RLS:** Enabled; readable by active platform admins only.

---

## Staff & Access Tables

> `get_hospital_staff_roster(p_hospital_id)` (function, `STABLE SECURITY DEFINER`, `20260727000001`)
> is the read path for this whole section from the Hospital app. RLS on `hospital_admins` /
> `clinic_admins` only lets a caller read their *own* row, so a direct client query returned an
> empty or self-only list silently — the function does its own "caller is an active admin at this
> hospital" check instead and returns `{ staff: [...], doctors: [...] }` in the shape the screen
> renders. Since `20260910000000` the `doctors` array also includes deactivated doctors and each
> carries `is_active`, so the app can show and reactivate them (its one other caller,
> `HospitalScheduleScreen`'s doctor picker, filters to active client-side). Since
> `20261221000001` each doctor also carries `avatar_url`
> (`COALESCE(doctors.avatar_url, users.avatar_url)`), so the Staff screen can draw the
> uploaded photo instead of initials — the photo was already being stored, just never
> returned here.

### `hospital_admins`
Links users to hospitals with an admin role.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `user_id` | uuid | no | FK → users |
| `role` | text | yes | `admin`, `owner`, `specialist`, `front_desk` |
| `credentials` | jsonb | yes | Login credential metadata |
| `created_at` | timestamptz | yes | |

### `clinic_admins`
Links users to clinics with a scoped role (`clinic_admin` or `front_desk`).

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `clinic_id` | uuid | no | FK → hospital_clinics |
| `hospital_id` | uuid | no | FK → hospitals |
| `user_id` | uuid | no | FK → users |
| `role` | text | yes | `clinic_admin` or `front_desk` |
| `is_active` | boolean | yes | Deactivate without deleting |
| `created_at` | timestamptz | yes | |

> Used to also have `auth_user_id` (a second identity path alongside `user_id`) — dropped
> after confirming zero production rows depended on it (`user_id` was already NOT NULL in
> practice). `requireRole()` and this table now have a single identity path.

### `hospital_clinics`
Individual clinics within a multi-clinic hospital.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `name` | text | no | |
| `description` | text | yes | |
| `is_active` | boolean | yes | |
| `sort_order` | integer | yes | |
| `created_at` | timestamptz | yes | |

---

## Clinical Tables

### `doctors`

> Since Aug 2026, a doctor's identity is their `users` row, not a `doctors` row — a doctor
> account is created hospital-agnostically (self-registered in the `doctors/` app, same
> shape as a patient signup) and then **linked** to one or more hospitals via
> `POST /api/doctors/link`, which inserts one `doctors` row per hospital affiliation, all
> sharing the same `user_id`. `hospital_id` stays `NOT NULL` on this table (schema
> unchanged), so a doctor with N hospitals has N rows here, not one hospital-agnostic row.
> `users.active_hospital_id` picks which row is "current" wherever a single doctor
> identity is needed (dashboard auth, mobile). All doctor-identity lookups across
> `web`/`mobile` fetch *all* matching `doctors` rows for a caller (not `.single()`), since
> more than one can now legitimately match.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `clinic_id` | uuid | yes | FK → hospital_clinics |
| `user_id` | uuid | yes | FK → users. Shared across every hospital a doctor is linked to — this is what makes the doctor's identity portable |
| `auth_user_id` | uuid | yes | Direct Supabase Auth UID. Legacy path from portal-created (not self-registered) doctor accounts; still resolved alongside `user_id` everywhere |
| `email` | text | yes | Portal login email |
| `full_name` | text | no | |
| `title` | text | yes | e.g. `Dr.` |
| `level` | text | yes | Cadre/rank — e.g. `Consultant`, `Senior Registrar`, `Registrar`, `SMO`, `MO`, `Intern`. Free text (no enum — set matches real-world hospital convention, not this app's to enumerate), self-declared by the doctor. Added `20260820000001`, mirrored on `doctor_profiles` |
| `qualification` | text | yes | e.g. `MBBS, FWACS` |
| `specialty_id` | uuid | yes | FK → specialties |
| `mdcn_number` | text | yes | MDCN licence number |
| `years_experience` | integer | yes | |
| `consultation_fee` | integer | yes | In ₦ |
| `virtual_fee` | integer | yes | In ₦ |
| `accepts_virtual` | boolean | yes | |
| `bio` | text | yes | |
| `avatar_url` | text | yes | |
| `avg_rating` | float8 | yes | Denormalised from reviews |
| `review_count` | integer | yes | |
| `is_active` | boolean | yes | Per-hospital activate/deactivate lever (one `doctors` row per affiliation, so deactivating is scoped to that hospital). A deactivated doctor stops appearing in that hospital's booking and queue flows until reactivated; nothing is deleted. Toggled from web `/dashboard/doctors` and, since `20260910000000`, the Hospital app's Staff screen — both call `PATCH /api/doctors/[id]` |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

### `doctor_profiles` *(added Aug 2026, migration `20260817000001`)*
A doctor's hospital-agnostic public profile and settings for **direct** (patient-initiated,
no-hospital) bookings — distinct from `doctors`, which stays per-hospital-affiliation and keeps
its own `consultation_fee`/`virtual_fee`/`bio`/etc. per link. One row per `users.id`, whether or
not that account has any `doctors` row at all.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `user_id` | uuid | no | Primary key, FK → users |
| `title` | text | yes | e.g. `Dr.` |
| `level` | text | yes | Cadre/rank, same free-text convention as `doctors.level` — see above |
| `specialty_id` | uuid | yes | FK → specialties |
| `bio` | text | yes | |
| `qualification` | text | yes | Free text, e.g. `MBBS, FWACS` |
| `years_experience` | integer | yes | |
| `virtual_fee` | integer | yes | ₦. Only shown/used if `accepts_direct_virtual` |
| `home_visit_fee` | integer | yes | ₦. Only shown/used if `accepts_direct_home_visit` |
| `accepts_direct_virtual` | boolean | no | Default `false` |
| `accepts_direct_home_visit` | boolean | no | Default `false` |
| `show_phone_to_patients` | boolean | no | Default `false`. Gates whether `users.phone` is included in `GET /api/public/doctors/*` responses — redacted server-side, never left to the client |
| `created_at` / `updated_at` | timestamptz | no | |

RLS: doctor manages their own row only (`user_id` resolves to `auth.uid()` via `users.auth_id`).
No public SELECT policy — patient-facing reads go through `GET /api/public/doctors/search` and
`GET /api/public/doctors/[id]` (service-role, explicit safe-column projection + phone redaction),
matching this app's established pattern for cross-account public reads.

### `doctor_qualification_documents` *(added Aug 2026, migration `20260817000001`)*
Uploaded credential/certificate files for a doctor's independent profile (e.g. licence, degree
certificate) — patients can view these on a doctor's public profile before booking directly.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `user_id` | uuid | no | FK → users |
| `title` | text | no | Doctor-provided label, e.g. "MDCN Licence" |
| `file_path` | text | no | Object path within the `doctor-credentials` Storage bucket — not a public URL |
| `uploaded_at` | timestamptz | no | |

RLS: doctor manages their own rows only. The `doctor-credentials` Storage bucket is **private**
(not public) — every read, by the owning doctor or a browsing patient, goes through a
service-role-generated signed URL (5-minute TTL) from `GET /api/doctors/qualifications` or
`GET /api/public/doctors/[id]`, never a direct Storage URL. This is the first Supabase Storage
bucket used anywhere in this project; there was no prior pattern for Storage RLS to follow, so
`storage.objects` access is scoped to each doctor's own `{user_id}/...` path prefix.

### `specialties`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `name` | text | no | e.g. `Cardiology` |
| `slug` | text | no | |
| `icon` | text | yes | Emoji or icon key |
| `is_active` | boolean | yes | |
| `sort_order` | integer | yes | |

### `time_slots`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `doctor_id` | uuid | no | FK → doctors |
| `slot_date` | date | no | |
| `start_time` | time | no | |
| `end_time` | time | no | |
| `is_virtual` | boolean | yes | |
| `is_available` | boolean | yes | |
| `max_capacity` | integer | yes | |
| `booked_count` | integer | yes | |
| `created_at` | timestamptz | yes | |

### `availability_templates`
Recurring weekly availability per doctor.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `doctor_id` | uuid | no | FK → doctors |
| `day_of_week` | integer | no | 0=Sun … 6=Sat |
| `start_time` | time | no | |
| `end_time` | time | no | |
| `slot_duration` | integer | yes | Minutes |
| `max_concurrent` | integer | yes | |
| `is_virtual` | boolean | yes | |
| `is_active` | boolean | yes | |
| `created_at` | timestamptz | yes | |

### `slot_overrides`
One-off date overrides (blocked days, holiday closures).

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `doctor_id` | uuid | no | FK → doctors |
| `override_date` | date | no | |
| `is_blocked` | boolean | yes | |
| `reason` | text | yes | |
| `created_at` | timestamptz | yes | |

---

## Patient Tables

### `dependents` (superseded, `20260827000001`)

A profile-only blob (name/DOB/relationship, no login) — replaced going forward by
`dependent_links` (below), which links to the dependent's own real account. No new rows can be
created via the app anymore; existing rows and the historical appointments/`transport_requests`
referencing them via `dependent_id` are untouched.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `user_id` | uuid | no | FK → users (the account holder) |
| `full_name` | text | no | |
| `date_of_birth` | date | yes | |
| `gender` | text | yes | |
| `relationship` | text | yes | e.g. `Child`, `Spouse` |
| `created_at` | timestamptz | yes | |

### `dependent_links` (`20260827000001`)

Links a caretaker's account to a dependent's own, independently-registered account — see the
migration-history entry above for the full design (identity resolution, RLS, the
`fn_set_appointment_patient_id` fix that made booking-for-a-dependent actually work).

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `caretaker_id` | uuid | no | FK → users |
| `dependent_id` | uuid | no | FK → users. Unique partial index `WHERE status='active'` — one active caretaker at a time |
| `relationship` | text | no | `spouse` \| `child` \| `parent` \| `sibling` \| `other` |
| `status` | text | no | `active` \| `unlinked` |
| `linked_at` | timestamptz | no | |
| `unlinked_at` | timestamptz | yes | |
| `unlinked_by` | uuid | yes | FK → users — whoever ended it (either side can, but the dependent only if 18+, see `POST /api/dependents/unlink`) |
| `created_at` | timestamptz | no | |

RLS: SELECT only (caretaker sees their own links, dependent sees links where they're the
dependent) — no INSERT/UPDATE policy at all; every write goes through the service-role-backed
`/api/dependents/link` and `/unlink` routes, same trust model as doctor-hospital linking.

### `user_insurance`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `user_id` | uuid | no | FK → users |
| `provider` | text | yes | HMO / insurer name |
| `plan_name` | text | yes | |
| `policy_number` | text | yes | |
| `created_at` | timestamptz | yes | |

---

## Care Plans *(added Oct 2026, migrations `20261013000006`, `2026102500000{1..4}`)*

A plan is a set of repeating tasks one patient works through: "check blood pressure daily
for 4 weeks". Written by the treating doctor during a consultation (hospital-linked or
independent), or by the patient for themselves. The patient ticks each occurrence; the
hospital reads progress as adherence.

Three decisions are split by who is entitled to make them:

- the **author** says *what* and *how often* — `care_plan_tasks.cadence` + `times_per_period`
- the **patient** says *when* — `care_plan_task_times` (clock time, and weekday or day of month)
- the **author** says *how long* — `care_plan_tasks.ends_on`

A doctor prescribing "three times a day" cannot know when this person eats, works or
sleeps, and a reminder at the wrong hour is one that gets dismissed until it is ignored.

### `care_plans`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `patient_id` | uuid | no | FK → users |
| `hospital_id` | uuid | yes | FK → hospitals. Null for a plan written by an independent doctor, and always null for `source='self'` |
| `doctor_id` | uuid | yes | FK → doctors. Null for `source='self'` |
| `created_by` | uuid | yes | FK → users |
| `title` | text | no | |
| `condition` | text | yes | What the plan manages, e.g. "Hypertension" |
| `notes` | text | yes | Free text for the patient |
| `status` | text | no | `active` / `completed` / `cancelled` |
| `starts_on` | date | no | |
| `ends_on` | date | yes | Null = ongoing |
| `next_check_in` | date | yes | |
| `created_at` / `updated_at` | timestamptz | no | |
| `source` | text | no | `clinical` (a doctor or hospital wrote it) or `self` (the patient's own goals). **Immutable** — trigger `trg_care_plans_source_immutable` refuses any change, in both directions (`20261025000002`) |

### `care_plan_tasks`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `plan_id` | uuid | no | FK → care_plans, ON DELETE CASCADE |
| `title` | text | no | 1–160 chars after trim |
| `cadence` | text | no | `daily` / `weekly` / `monthly` / `once`. `monthly` added `20261025000003` |
| `times_per_period` | smallint | no | Default 1. How many times within one cadence period — 3 + `daily` is three times a day, 2 + `weekly` is twice a week. **Renamed from `times_per_day`** (`20261025000003`); the old name could only count inside a day, so "twice a week" was inexpressible. CHECK caps it *per period*: 12 daily, 7 weekly, 31 monthly, 1 for `once` |
| `ends_on` | date | yes | Last day the task is asked for; null runs as long as the plan (`20261025000004`). Trigger `trg_care_plan_task_end_is_sane` refuses a date before the plan's `starts_on` |
| `due_on` | date | yes | For `cadence='once'` |
| `sort_order` | int | no | |
| `created_at` | timestamptz | no | |

### `care_plan_task_times` *(`20261025000001`)*

The patient's chosen times for one task — one row per occurrence, so "three times a day"
is three rows.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `task_id` | uuid | no | FK → care_plan_tasks, ON DELETE CASCADE |
| `slot` | smallint | no | 0-based position within the period, `0 <= slot < 31`. Lets a log name its occurrence without depending on the clock time, which the patient may change later |
| `time_of_day` | time | no | |
| `day_of_week` | smallint | yes | ISO weekday, 1 = Monday. Set for `weekly`, null otherwise (`20261025000003`) |
| `day_of_month` | smallint | yes | 1–28 only, so a monthly reminder also occurs in February. Set for `monthly` (`20261025000003`) |
| `enabled` | boolean | no | Silences one occurrence without losing the time chosen for it |
| `created_at` / `updated_at` | timestamptz | no | |

Unique on `(task_id, slot)`.

### `care_plan_task_logs`

One row per tick.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `task_id` | uuid | no | FK → care_plan_tasks |
| `plan_id` | uuid | no | FK → care_plans |
| `done_on` | date | no | The patient's **local** calendar date, sent by the client — not a UTC slice (REP-052) |
| `slot` | smallint | no | Which occurrence of the period (`20261025000001`). Existing rows default to 0, correct for every once-a-day task |
| `done_at` | timestamptz | no | Server-timed |
| `logged_by` | uuid | yes | FK → users |

Unique on `(task_id, done_on, slot)`. Was `(task_id, done_on)`, which made the second
and later doses of a multi-occurrence task untickable.

`reading_id` (uuid, nullable, FK → `patient_readings`, added Nov 2026) links a tick to the
number entered with it, so consistency and values come from one event rather than two rows
nobody joined. Null for a plain tick.

`care_plan_tasks.measure` (text, nullable, added Nov 2026) turns a task from "tick it" into
"tick it and tell me the number": `bp`, `blood_sugar`, `weight`, `temperature`, `pulse`,
`spo2`, or null for a plain tick.

---

## Adherence, Readings & Sharing *(added Nov 2026, migration `20261129000001`)*

### `patient_readings`

Measurements the patient takes **at home**, or their caregiver takes for them. Distinct from
`vitals_audit_log`, which is one appointment's clinician-taken, immutable set — these are the
patient's own series, correctable by them for 7 days, and are what the adherence graph, the
care-progress share and the doctor's "between visits" panel read.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `patient_id` | uuid | no | FK → users (CASCADE) |
| `kind` | text | no | `bp`, `blood_sugar`, `weight`, `temperature`, `pulse`, `spo2` |
| `value` | numeric(6,2) | no | Systolic for `bp`; the single figure otherwise |
| `value2` | numeric(6,2) | yes | Diastolic. Required for `bp`, must be null for every other kind |
| `unit` | text | no | `mmHg`, `mg/dL`, `mmol/L`, `kg`, `degC`, `bpm`, `%`. Carried on the row, not inferred — a sugar in mmol/L read back as mg/dL is a clinical error, not a display bug |
| `taken_at` | timestamptz | no | Default `now()` |
| `taken_on` | date | no | The patient's **local** calendar day, supplied by the client, so an 11pm reading is not moved into tomorrow |
| `note` | text | yes | ≤ 500 chars |
| `task_id` | uuid | yes | FK → care_plan_tasks (SET NULL). The occurrence this answers, where it came from one |
| `recorded_by` | uuid | yes | FK → users. Stamped by trigger from the session, never client-supplied |
| `source` | text | no | `patient`, `caregiver`, `clinician`. Stamped by the same trigger |

**Constraints:** `patient_readings_in_range` (per-kind bounds — a typo guard, not a clinical
range: a transposed `1620/80` makes every other point on a graph unreadable);
`patient_readings_unit_matches_kind`; `patient_readings_not_future`.
**Indexes:** `(patient_id, kind, taken_on DESC)`, partial on `task_id`.
**Realtime:** in `supabase_realtime`, so a caregiver sees a reading land.

### `appointment_responses`

The patient answering an appointment reminder. A table rather than a column, because the
answer changes — somebody confirms two days out and asks to move it the next morning, and the
front desk needs to see that it changed, not only what it changed to.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (CASCADE) |
| `responded_by` | uuid | yes | FK → users. Stamped by trigger |
| `intent` | text | no | `attending`, `reschedule`, `not_attending` |
| `reason` | text | yes | ≤ 500 chars. **Optional on purpose** — a mandatory reason produces a field full of "." |
| `created_at` | timestamptz | no | |

`appointments.attendance_intent` and `attendance_intent_at` are denormalised from this by the
`stamp_attendance_intent` trigger, so the day list can show it without a per-row subquery.
**Null means "has not answered", which is NOT "not coming"** and must never be rendered as it.

### `appointment_reminders`

The delivery ledger that makes the reminder sweep idempotent. `UNIQUE (appointment_id, kind)`
is the entire mechanism: a sweep that runs twice, or two overlapping sweeps, cannot send the
same reminder twice because the second insert loses.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (CASCADE) |
| `kind` | text | no | `t_minus_2`, `t_minus_1`, `day_of` |
| `sent_at` | timestamptz | no | Written **after** delivery is attempted, so a failure retries |
| `sent_via` | text[] | no | |
| `notification_id` | uuid | yes | FK → notifications (SET NULL) |

**RLS: on, with no client policy and no grant** — service-role sweep only, by omission.

### `care_progress_shares`

One patient's consent to show their adherence to one named person, resolved by the
recipient's `users.patient_code`. Created `pending`; nothing is readable until the recipient
accepts; either side can end it; it expires on its own.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `patient_id` | uuid | no | FK → users (CASCADE) |
| `recipient_id` | uuid | no | FK → users (CASCADE) |
| `scope` | text | no | `adherence` (percentage and streak only) · `adherence_readings` (adds the numbers) · `full` (adds the plan, whose task titles name the drug and therefore the condition). Default `adherence` |
| `status` | text | no | `pending`, `active`, `declined`, `revoked`, `expired` |
| `relation` | text | yes | `doctor`, `caregiver`, `patient`, `family`, `other`. A label for the patient's own list, **not** a permission |
| `invited_at` / `accepted_at` / `ended_at` / `ended_by` | | | |
| `expires_at` | timestamptz | no | Default `now() + 90 days`. A share that runs until revoked is one nobody remembers to revoke |
| `note` | text | yes | ≤ 300 chars |

**Index:** `care_progress_shares_one_live` — unique on `(patient_id, recipient_id)` where
status is `pending`/`active`, so two rows with different scopes cannot both be live.
**No INSERT/UPDATE policy:** every write goes through `/api/care-shares`, because two rules
are not row predicates — the code lookup must be rate-limited or the endpoint enumerates
account names, and a recipient must never be able to widen their own scope.

### `care_progress_share_events`

Every state change, written by the `log_care_progress_share_event` trigger and surviving the
share's deletion. Consent that cannot be audited afterwards is indistinguishable from no
consent, and this is health data leaving the patient's own record.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `share_id` | uuid | yes | FK → care_progress_shares (SET NULL) |
| `patient_id` / `recipient_id` / `actor_id` | uuid | yes | Kept flat, not FK-joined, so the row outlives the share |
| `event` | text | no | `invited`, `accepted`, `declined`, `revoked`, `expired`, `scope_changed` |
| `scope` | text | yes | |
| `at` | timestamptz | no | |

### `caregivers`

**A new kind of account**, modelled as a membership table the way `doctors` and
`hospital_admins` are — `users` has no `role` column, and adding one would put a second
competing answer to "what is this account" in the schema. Having a row here *is* being a
caregiver, and it grants nothing on its own.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `user_id` | uuid | no | FK → users, **unique** (CASCADE) |
| `caregiver_code` | text | no | Unique, auto-generated by `generate_caregiver_code()`. Same 6-char unambiguous alphabet as `doctor_code` and `patient_code`, kept as its own column for the same reason those two are separate |
| `kind` | text | no | `professional`, `family` |
| `qualification` | text | yes | ≤ 160 chars. **Self-asserted and unchecked** |
| `verification` | text | no | `unverified` (the only value this build produces), `pending`, `verified`, `rejected`. Nothing here verifies a licence; the column exists so a screen can say "unverified" honestly rather than implying a check that never happened |
| `is_active` | boolean | no | Default true |

### `caregiver_assignments`

One caregiver to one client. Either side may propose it; the **other** side accepts.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `caregiver_id` | uuid | no | FK → caregivers (CASCADE) |
| `client_id` | uuid | no | FK → users (CASCADE) |
| `status` | text | no | `pending`, `active`, `declined`, `ended` |
| `scope` | text | no | `monitor` (see the plan, ticks, readings, appointments) · `monitor_record` (also tick and enter readings on the client's behalf). **Only the client may set this** |
| `invited_by` | text | no | `caregiver` or `client`. Part of the permission model, not just history: the side that invited cannot accept its own invitation |
| `relationship` / `note` | text | yes | |
| `invited_at` / `accepted_at` / `ended_at` / `ended_by` | | | |

**Index:** `caregiver_assignments_one_live` — unique on `(caregiver_id, client_id)` where
status is `pending`/`active`.

### Why caregiver reach is NOT `current_patient_ids()`

That function grants the standing to **book, pay for and cancel** appointments as the other
person. Right for a parent and their child; wrong for a home-care worker with eight unrelated
clients. So caregiver access is its own set of functions, granted table by table, and is
read-only unless the assignment says `monitor_record`:

| Function | Returns | Granted to |
|---|---|---|
| `my_caregiver_client_ids()` | clients of an active assignment | `authenticated` |
| `my_caregiver_recordable_ids()` | the `monitor_record` subset | `authenticated` |
| `am_i_caregiver()` | boolean, for the app's mode switch | `authenticated` |
| `shared_with_me(p_min_scope)` | patients who shared at or above a scope. Enforces `expires_at` itself, so the expiry holds even if no sweep runs | `authenticated` |
| `may_see_adherence(p_patient_id)` | self/caretaker, caregiver, share recipient, staff of a hospital with an active plan for them, or the doctor on a live appointment | `authenticated` |
| `shared_care_schedule(p_patient_id)` | the schedule **with titles stripped** — cadence, count, window, measure kind | `authenticated` |
| `shared_care_times(p_patient_id)` | chosen weekday / day-of-month / clock time | `authenticated` |
| `shared_care_logs(p_patient_id, p_since)` | ticks as `(task, day, slot)` | `authenticated` |
| `due_appointment_reminders(p_limit)` | reminders due now | **`service_role` only** |

The three `shared_care_*` functions exist because consistency is *derived from the plan*, and
the narrowest share deliberately does not grant the plan. Rather than widen that policy they
hand back the skeleton without titles: `"Metformin 500mg, morning"` becomes
`('daily', 1, no end date)`. The arithmetic stays in `packages/shared/lib/carePlanAdherence.ts`
for every caller, so a figure quoted over a share matches the one the patient sees.

---

---

## Billing & Payments

### `subscription_plans`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `name` | text | no | `starter`, `pro`, `growth`, `enterprise` |
| `display_name` | text | no | Human-readable |
| `price_monthly` | integer | no | In ₦ |
| `price_annual` | integer | yes | In ₦ |
| `max_doctors` | integer | yes | null = unlimited |
| `max_monthly_bookings` | integer | yes | null = unlimited; enforced by DB trigger |
| `features` | jsonb | yes | Feature flag map |
| `is_active` | boolean | yes | |
| `sort_order` | integer | yes | |
| `created_at` | timestamptz | yes | |

### `hospital_subscriptions`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals (unique — one plan per hospital) |
| `plan_id` | uuid | no | FK → subscription_plans |
| `status` | text | no | `active`, `trialing`, `past_due`, `cancelled` |
| `billing_cycle` | text | yes | `monthly` or `annual` |
| `current_period_start` | timestamptz | yes | |
| `current_period_end` | timestamptz | yes | |
| `trial_ends_at` | timestamptz | yes | |
| `paystack_customer_id` | text | yes | Paystack (not yet live) |
| `paystack_sub_code` | text | yes | |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

### `payments`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | yes | FK → appointments |
| `patient_id` | uuid | no | FK → users |
| `hospital_id` | uuid | no | FK → hospitals |
| `amount` | integer | no | In kobo (₦ × 100) |
| `currency` | text | no | Default `NGN` |
| `platform_fee` | integer | no | Queue's cut |
| `hospital_payout` | integer | yes | Hospital's net |
| `status` | text | no | `pending`, `success`, `failed`, `refunded` |
| `method` | text | yes | `card`, `bank_transfer` |
| `paystack_ref` | text | yes | |
| `paystack_access_code` | text | yes | |
| `paid_at` | timestamptz | yes | |
| `refund_reason` | text | yes | |
| `refunded_at` | timestamptz | yes | |
| `metadata` | jsonb | yes | |
| `created_at` | timestamptz | yes | |

### `payouts`
Batch hospital payouts.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `amount` | integer | no | In ₦ |
| `status` | text | no | `pending`, `paid` |
| `period_start` | date | no | |
| `period_end` | date | no | |
| `booking_count` | integer | yes | |
| `bank_account` | text | yes | |
| `transfer_ref` | text | yes | |
| `paid_at` | timestamptz | yes | |
| `created_at` | timestamptz | yes | |

---

## Content & Media

### `reviews`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (unique — one review per appointment) |
| `patient_id` | uuid | no | FK → users |
| `doctor_id` | uuid | no | FK → doctors |
| `hospital_id` | uuid | no | FK → hospitals |
| `rating` | integer | no | 1–5 |
| `body` | text | yes | |
| `hospital_reply` | text | yes | |
| `replied_at` | timestamptz | yes | |
| `is_visible` | boolean | yes | |
| `created_at` | timestamptz | yes | |

### `notifications`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `user_id` | uuid | no | FK → users |
| `type` | text | no | `booking_confirmed`, `reminder`, etc. |
| `title` | text | no | |
| `body` | text | no | |
| `data` | jsonb | yes | Deep-link payload |
| `is_read` | boolean | yes | |
| `sent_via` | text[] | yes | `['push', 'sms', 'email']` |
| `sent_at` | timestamptz | yes | |
| `created_at` | timestamptz | yes | |

### `appointment_documents`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (CASCADE DELETE) |
| `uploaded_by` | uuid | no | FK → users |
| `url` | text | no | Storage URL |
| `file_name` | text | yes | |
| `mime_type` | text | yes | |
| `file_size` | integer | yes | Bytes |
| `doc_type` | text | yes | `referral`, `result`, `prescription` |
| `created_at` | timestamptz | yes | |

### `hospital_images`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `url` | text | no | |
| `caption` | text | yes | |
| `sort_order` | integer | yes | |
| `created_at` | timestamptz | yes | |

---

## Reference Tables

### `services`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `specialty_id` | uuid | yes | FK → specialties |
| `name` | text | no | |
| `description` | text | yes | |
| `base_price` | integer | yes | In ₦ |
| `virtual_price` | integer | yes | In ₦ |
| `duration_mins` | integer | yes | |
| `is_active` | boolean | yes | |
| `created_at` | timestamptz | yes | |

### `hospital_operating_hours`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals |
| `day_of_week` | integer | no | 0=Sun … 6=Sat; unique per hospital |
| `open_time` | time | no | |
| `close_time` | time | no | |
| `is_closed` | boolean | yes | |

### `virtual_sessions`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `appointment_id` | uuid | no | FK → appointments (unique; CASCADE DELETE) |
| `status` | text | no | `waiting`, `active`, `ended` |
| `room_name` | text | yes | |
| `room_url` | text | yes | |
| `host_token` | text | yes | Legacy: no longer written (the doctor gets the host token only in the `/api/virtual/token` response) and not selectable by clients since `20261013100001` |
| `guest_token` | text | yes | Patient token |
| `started_at` | timestamptz | yes | |
| `ended_at` | timestamptz | yes | |
| `duration_secs` | integer | yes | |
| `recording_url` | text | yes | |
| `created_at` | timestamptz | yes | |

### `emr_integrations`

| Column | Type | Nullable | Notes |
|---|---|---|---|
| `id` | uuid | no | Primary key |
| `hospital_id` | uuid | no | FK → hospitals (unique) |
| `system_name` | text | no | |
| `fhir_base_url` | text | yes | |
| `auth_type` | text | yes | |
| `credentials` | jsonb | yes | Encrypted at rest |
| `sync_status` | text | yes | |
| `last_sync_at` | timestamptz | yes | |
| `error_message` | text | yes | |
| `is_active` | boolean | yes | |
| `created_at` | timestamptz | yes | |
| `updated_at` | timestamptz | yes | |

---

## Junction Tables

| Table | Columns | Purpose |
|---|---|---|
| `doctor_specialties` | `doctor_id` → doctors, `specialty_id` → specialties | Many-to-many doctor ↔ specialty |
| `hospital_specialties` | `hospital_id` → hospitals, `specialty_id` → specialties | Many-to-many hospital ↔ specialty |

---

## DB Triggers

| Trigger | Table | Event | Purpose |
|---|---|---|---|
| `appointment_status_guard` | `appointments` | BEFORE UPDATE OF status | Blocks changes FROM `completed`, `cancelled`, `no_show` |
| `enforce_plan_booking_limit` | `appointments` | BEFORE INSERT | Rejects insert if hospital has hit `max_monthly_bookings` for their plan |
| `enforce_single_live_booking_per_slot` | `appointments` | BEFORE INSERT/UPDATE OF doctor_id, appointment_date, start_time, status, slot_id | One live appointment per (doctor, date, start_time) when no `slot_id` is set — `time_slots` is empty in production, so `reserve_appointment_slot` never ran its capacity check and two patients could hold one time. Exempts emergencies and staff-booked walk-ins (`20261027000001`) |
| `stamp_consult_end` | `appointments` | BEFORE UPDATE OF status | Sets `consult_ended_at` on any transition to `completed`/`cancelled`/`no_show` when a consult had started, so `consult_duration_secs` computes whichever path closed it — the queue's wait estimate is the median of that column (`20261027000001`) |
| `set_checked_in_at` | `appointments` | BEFORE INSERT/UPDATE | Stamps `checked_in_at` once, on first entry to `checked_in`/`in_progress` (`20260805000001`) |
| `renumber_queue_after_change` | `appointments` | AFTER INSERT/UPDATE OF status, doctor_id, assigned_doctor_id, urgency, checked_in_at | Recomputes `queue_position`/`estimated_wait` for the affected doctor-day(s) under an advisory lock. **Returns early when `check_in_date` is null** (`20260805000001`) |

---

## Applied Migrations

| File | What it does |
|---|---|
| `20260531115800` | Patient booking RLS + time_slots RLS |
| `20260531115900` | Fix hospital_admins role constraint |
| `20260531120000` | Add `credentials` JSONB to hospital_admins |
| `20260531120100` | Add unique constraint on `users.auth_id` |
| `20260531120200` | Create `user_insurance` table + RLS |
| `20260531130000` | users RLS |
| `20260531140000` | dependents RLS |
| `20260531150000` | RLS on specialties, doctors, services, operating_hours, notifications, appointment_documents, hospitals |
| `20260531160000` | doctor_specialties RLS |
| `20260601000000` | reviews RLS |
| `20260601010000` | Unique constraint on operating_hours (hospital_id, day_of_week) |
| `20260601020000` | Tighten time_slots UPDATE policy |
| `20260601030000` | RLS on hospital_admins, hospital_subscriptions, payments, payouts, virtual_sessions, emr_integrations |
| `20260601040000` | reviews policy + one-review-per-appointment constraint |
| `20260601050000` | RLS on subscription_plans, availability_templates, slot_overrides, hospital_images |
| `20260601060000` | CASCADE deletes on appointment_documents + virtual_sessions; performance indexes |
| `20260714000000` | Add `latitude`, `longitude` (double precision) to hospitals |
| `20260719000000` | Create `vitals_audit_log` table + RLS |
| `20260719000001` | `guard_appointment_status` trigger + `enforce_plan_booking_limit` trigger |
| … | *(`20260719000002` through `20260724000004` predate this list and aren't documented here — pre-existing gap, not introduced this session)* |
| `20260726000001` | `get_doctor_queue`: add caller authorisation check, revoke `anon` grant |
| `20260726000002` | `increment_slot_booking`: revoke `anon`/`authenticated`, grant `service_role` only |
| `20260726000003` | *(superseded, kept for history)* first attempt at column-level privacy on `doctors`/`hospitals` — a no-op, see `000004` |
| `20260726000004` | Column-privacy fix for `doctors`/`hospitals`: revoke `anon`'s table-level SELECT, grant an explicit column allowlist (closes a direct-PostgREST leak of `doctors.email`/`auth_user_id`/`mdcn_number` and `hospitals.email`/`registration_number`/`mdcn_accreditation`) |
| `20260726000005` | `clinic_admins` identity collapse, prep: fix `vitals_audit_log`'s front-desk policy and `get_doctor_queue` to key on `user_id` instead of the dead `auth_user_id`; `user_id` set NOT NULL |
| `20260726000006` | `clinic_admins`: drop `auth_user_id` column |
| `20260726000007` | Add `counter_reconciliation_log` table + `recompute_denormalised_counters()` + nightly `pg_cron` schedule |
| … | *(`20260727000001` through `20260801000001` predate this list and aren't documented here — pre-existing gap, not introduced this session)* |
| `20260803000001` | Doctor referrals: add `referred_by_doctor_id`, `referring_hospital_id`, `referral_reason` to `appointments` |
| `20260803000002` | `get_doctor_queue`: return the new referral columns |
| `20260804000001` | `Doctors can read own appointments` RLS policy: also match doctors linked via `user_id` (previously `auth_user_id` only) |
| `20260804000002` | Add `reschedule_count` to `appointments` + `enforce_reschedule_limit` trigger (cap at 1 free reschedule per booking chain) |
| `20260804000003` | `process_missed_appointments()` + daily pg_cron job: auto no-show (2+ days) and reschedule-prompt notification (1 day) |
| `20260805000001` | Add `checked_in_at`; `renumber_doctor_queue()` + `set_checked_in_at`/`renumber_queue_after_change` triggers — queue position now ordered by actual check-in time and assigned atomically (fixes duplicate `queue_position` values from the old read-then-write JS computation) |
| `20260806000001` | Add `waiting_time_secs` generated column (check-in to consultation start), same shape as `consult_duration_secs` |
| `20260807000001` | Add `referring_clinic_id` to `appointments` — supports same-hospital clinic-to-clinic referrals, not just cross-hospital ones |
| `20260808000001` | `get_doctor_queue`: return `referring_clinic_name` alongside the existing referral columns |
| `20260809000001` | `process_missed_appointments()`: also sweep stale `checked_in`/`in_progress` rows by `check_in_date` (independent of `appointment_date`) — `checked_in` past that day with no consult started → `no_show`; `in_progress` past that day → `completed` |
| `20260816000001` | Independent, multi-hospital doctor accounts: add `users.active_hospital_id` (FK → hospitals) + index; RLS policy letting a doctor set it themselves, but only to a hospital where they have an active `doctors` row |
| `20260816000002` | **Security fix:** `users`' insert/update RLS policies (from `20260531130000`) had no `WITH CHECK` on column values, so any signed-in user could set their own `is_super_admin`/`is_verified`/`patient_number`, or hijack another (not-yet-registered) identity's `auth_id`, via a raw PostgREST call — revokes the table-level `INSERT`/`UPDATE` grants and re-grants an explicit safe-column allowlist (mirrors the `doctors`/`hospitals` column-privacy pattern from `20260726000004`); `auth_id`/`email` stay in the allowlist (three onboarding flows need to write them) but are pinned by `WITH CHECK` to the caller's own `auth.uid()`/JWT email; folds in and drops `20260816000001`'s standalone active-hospital policy to avoid a multiple-permissive-policy OR-bypass |
| `20260817000001` | Direct-to-doctor booking: `appointments.hospital_id`/`doctor_id` now nullable, adds `doctor_user_id` + `home_visit_address` + `appointments_booking_shape_check`; fixes `check_duplicate_active_booking()` for the hospital-less shape; adds `doctor_profiles`, `doctor_qualification_documents`, the private `doctor-credentials` Storage bucket, and a `Doctors can read own direct appointments` policy. First attempt at the CHECK constraint required `doctor_id NOT NULL` on every hospital booking and failed against 10 live rows (doctor assigned at check-in, not booking time) — fixed to only require `hospital_id NOT NULL` |
| `20260820000001` | Doctor cadre/level: adds `doctors.level` and `doctor_profiles.level` (free text, self-declared, no enum) |
| `20260821000001` | Short Doctor ID: adds `users.doctor_code` (unique, NOT NULL, 6-char unambiguous-alphabet code via `generate_doctor_code()` + a `BEFORE INSERT` trigger, backfilled for existing rows) — replaces the raw `users.id` UUID as what a hospital admin types into "Link Existing Doctor" |
| `20260821000002` | `get_doctor_queue`: return `hospital_id` alongside each row, needed by the doctors app live queue's new inline Refer quick-action |
| `20260821000003` | Manual queue reordering: adds `appointments.queue_rank_override` (numeric, fractional/gap-ranking key) and `next_up_alert_sent_at` (one-shot alert guard); `renumber_doctor_queue()`'s ORDER BY now keys off `COALESCE(queue_rank_override, extract(epoch from checked_in_at))` instead of raw `checked_in_at`, so a manual reorder survives future renumbers; new `move_appointment_in_queue(p_appointment_id, p_new_position)` SECURITY DEFINER function, revoked from `authenticated` (service-role API route only) |
| `20260821000004` | Fixes `vitals_audit_log`'s `"Front desk can read clinic vitals"` policy to also match `hospital_admins.role = 'front_desk'` (a hospital-wide front-desk account), not just `clinic_admins` — that account type could never read the vitals audit log before this |
| `20260823000001` | `renumber_doctor_queue()`'s `estimated_wait` formula gains a baseline term: previously only `(position-1) * avg_consult_duration_secs` (implicitly assuming the first patient in line waits zero minutes after check-in). Now `estimated_wait = round((avg_wait_secs + (position-1) * avg_consult_secs) / 60)`, where `avg_consult_secs` stays per-doctor but `avg_wait_secs` (`waiting_time_secs`) is scoped to the doctor's own `clinic_id` if they have one, else hospital-wide — check-in-to-start overhead is treated as an operational/clinic characteristic, not a per-doctor one. NULL only when both averages are null; a single missing average is treated as 0 |
| `20260823000002` | Adds `"Patients can read own vitals"` SELECT policy on `vitals_audit_log` — previously **no** patient-facing policy existed at all (only doctor and front-desk ones), which silently broke the patient app's "Vitals recorded during visit" section (compounding the fact it was ALSO still reading the long-dropped `appointments.vitals_*` columns — see `Queue-API-Routes.md`) |
| `20260823000003` | **Infrastructure fix, not a schema change:** `ALTER PUBLICATION supabase_realtime ADD TABLE ...` for `appointments`, `virtual_sessions`, `transport_requests`, `ambulance_current_location`, `notifications`. Discovered live while building the patient app's "ring" alert: the publication — what Postgres logical replication actually uses to emit `postgres_changes` events, independent of and upstream of RLS — contained only `transport_patient_location`. Every other realtime subscription in the codebase (8 separate screens watching `appointments` alone, across web/doctors/mobile) had been silently inert since written: no error, the subscription just never fires. Confirmed via direct query against the live publication before writing the fix, not guessed |
| `20260825000001` | Adds `can_view_patient_profile(p_patient_id)` (`STABLE SECURITY DEFINER`) + a `users` SELECT policy using it, so a doctor/front-desk viewer can read their patient's basic profile (name, phone, DOB, gender) for an appointment they're already allowed to see. `users` previously had only "read own profile" policies, so `PatientConsultScreen.tsx`'s embedded `patient:users!appointments_patient_id_fkey(...)` join always silently resolved to null. **First attempt used a plain `EXISTS (SELECT 1 FROM appointments WHERE patient_id = users.id)` directly in the policy** — caused `infinite recursion detected in policy for relation "users"` for every query against `users` (including a doctor's own login self-lookup) because `appointments`' own SELECT policies query `users` right back to resolve `auth.uid()`. Broke doctor login app-wide for a few minutes before being caught and rolled back; fixed the same way `current_doctor_ids()` avoids this — a `SECURITY DEFINER` function's internal queries bypass RLS entirely, so resolving the relationship inside the function never re-triggers `users`' policies |
| `20260826000001` | Per-clinic booking eligibility: adds `hospital_clinics.min_age`/`max_age`/`gender_restriction` (all nullable — null/null/null = all ages, all genders) + `check_clinic_booking_eligibility()`, a `BEFORE INSERT ON appointments` trigger (same pattern as `check_duplicate_active_booking`/`check_plan_booking_limit`) blocking a booking whose patient (or dependent, resolved the same `dependent_id`-vs-`patient_id` way) doesn't meet the target clinic's configured restriction. Exempts `urgency = 'emergency'`. Unknown DOB/gender is treated as a hard block (not a pass), asking the patient to complete their profile, rather than assuming eligibility |
| `20260827000001` | **Real-account dependent linking** — replaces the old profile-only `dependents` table (name/DOB/relationship blob, no login, still kept for historical rows) with linking to a dependent's own real, independently-registered account. Adds `users.patient_code` (mirrors `doctor_code` exactly, kept as a separate column/concept on purpose) and `dependent_links` (`caretaker_id`, `dependent_id`, `relationship`, `status`, `unlinked_at`/`unlinked_by`; unique partial index on `dependent_id WHERE status='active'` — a dependent can only have one active caretaker at a time, enforced at the DB level). Adds `current_patient_ids()` (`SECURITY DEFINER`, mirrors `current_doctor_ids()`) and extends `appointments`' patient SELECT/INSERT/UPDATE policies, a new `users` SELECT policy, and `vitals_audit_log`'s patient policy to use it — applied and verified one policy at a time (self-lookup re-tested after each), learned from `20260825000001`'s recursion incident. Also fixed, as a side effect of the same change: `patients_insert_own`'s `WITH CHECK (true)` had been unconditionally granting every authenticated user permission to insert an appointment under **any** `patient_id` (Postgres OR-combines permissive policies, so this made the real identity check in `appointments_patient_insert` moot) — tightened to the real, now dependent-aware check. **Critical fix found only by testing a real insert, not by reading RLS**: a pre-existing trigger, `fn_set_appointment_patient_id` (predates this migration, not otherwise documented), unconditionally overwrote `NEW.patient_id` to the caller's own resolved id on every direct client insert — presumably why `dependent_id` existed as a separate column in the first place. Fixed to only force it back when the client's `patient_id` isn't in `current_patient_ids()`, preserving the original anti-spoofing behavior (confirmed live: still can't set `patient_id` to an unrelated stranger) while allowing "book using my linked dependent's own account." `check_duplicate_active_booking`/`check_clinic_booking_eligibility` needed no changes — both already resolve age/gender/duplicates via `patient_id` when `dependent_id IS NULL`, exactly this shape. "Caretaker always pays" is enforced in `web/src/app/api/payments/initialize/route.ts` (application code, not RLS) — see `Queue-API-Routes.md` |
| `20260828000001` | **Ambulance dispatch supply visibility** — production had 11 transport requests, all `no_unit_available`, 0 dispatch offers ever made: `find_candidate_units` requires a GPS fix newer than 120s, and Android battery optimisation routinely suspends the crew app past that. Loosens/reworks the freshness gate so a unit that pinged recently-ish stays dispatchable, and surfaces the supply funnel (`candidates_found`, filtered/rejected counts) so an empty round is diagnosable |
| `20260828000002` | **Coverage monitor** — the same 2026-08-28 audit found `units_on_shift = 0`: units exist, nobody is signed on. Adds the analysis behind `/dashboard/ambulances/coverage` (and the Hospital app's Coverage screen) that distinguishes a coverage gap (no rota) from an adoption gap (fleet registered, not on duty) from a capacity gap, so an operator sees it before a patient in an emergency does |
| `20260828000003` | **Hospital type vocabulary** — web and mobile were writing disjoint free-text values into `hospitals.type` (web: `hospital`/`clinic`/`specialist_center`/`diagnostic`; mobile: `General`/`Teaching`/`Federal`/…). Nothing branched on it, but the column conflated "what care" with "who owns it". Splits into a defined vocabulary along one axis; both clients aligned |
| `20260828000004` | **Location clock skew** — a crew phone with a wrong system clock stamped `recorded_at` 70 minutes in the past, and dispatch (correctly, by the rule as written) treated the unit as stale and excluded it. Makes the freshness check tolerant of clock skew so a bad device clock no longer removes a real on-duty unit from the network |
| `20260903000001` | **Doctor multi-clinic assignment** — a doctor can be assigned to several clinics within one hospital but is "active" in only one at a time. `doctors.clinic_id` keeps its exact current meaning ("currently active clinic"); every operational read is unchanged. New `doctor_clinics` (`doctor_id`, `clinic_id`) is the assignment *pool* — which clinics a doctor may be active in — written by the clinic-detail "Doctors in this clinic" assign/unassign/Set-Active UI on web and in the Hospital app |
| `20260910000000` | **Roster returns inactive doctors** — `get_hospital_staff_roster`'s `doctors` sub-select drops its `is_active = true` filter and adds `is_active` to each row, so the Hospital app's Staff screen can show a deactivated doctor and offer an Activate button (parity with web `/dashboard/doctors`). Two lines of the function body; auth check, `staff` sub-select, and grants unchanged. No table change — `doctors.is_active` already existed. The RPC's one other caller, `HospitalScheduleScreen`'s doctor picker, filters `is_active !== false` client-side (not `=== true`, so a missing flag counts as active during the app-build-vs-migration window) |
| `20261013100002` | **Patient appointment guard** — BEFORE INSERT/UPDATE triggers: a patient-side PostgREST caller may only cancel; approval derives from `hospitals.approval_mode`; queue/consult/clinical fields can't be set by patients; booking advisory lock against the duplicate-booking race (repair REP-030–033) |
| `20261013300001` | **Server-side refund on every patient cancel** — closes a gap in `20261013100002` where resending `refund_pct = 100` kept a full refund on a late cancel (REP-032) |
| `20261013100001` | **Call tokens + ambulance requests** — `virtual_sessions`: staff policies (incl. three production-only ones) dropped, `host_token` cleared and not selectable, no client writes; trigger ends the session when the appointment completes/cancels/no-shows. `transport_requests`: no client INSERT/UPDATE/DELETE, `unit_matches_status` allows cancelling while searching, inbound-read policy excludes crew, `one_live_emergency_per_requester` unique index (REP-001/004/010/013/014/016) |
| `20261013000007` | **Internal SECURITY DEFINER functions are server-only** — revokes client (PUBLIC/anon/authenticated) EXECUTE on `anonymize_user`, `record_unit_location`, `accept_dispatch_offer`, `get_request_pickup_latlng`, `rank_destination_hospitals`, `increment_rate_limit` and the dispatch/retention sweepers; anon could previously wipe any user's PII or move any ambulance (audit C1–C3, H7, M1) |
| `20261013000008` | **`notifications` INSERT own-only** — replaces `service_insert_notifications` (anon/authenticated, `WITH CHECK (true)`) with `notifications_insert_own` (authenticated, `user_id` = caller) (audit H2) |
| `20261013000009` | **Appointment staff policies** — `appointments_hospital_select`/`_update` require an active, non-`ambulance_crew` `hospital_admins` row (audit H8) |
| `20261013000010` | **Direct booking slot** — unique partial index `appointments_direct_doctor_slot_live (doctor_user_id, appointment_date, start_time)` over `confirmed`/`checked_in`/`in_progress`; approve returns 409 on conflict (audit M6) |
| `20261013200001` | **Patient cancel works; no past bookings** — `appointments_patient_update` gains a WITH CHECK allowing `cancelled`; repo-only `patients_update_own` dropped; `reject_patient_past_booking` BEFORE INSERT trigger (Lagos date) (audit H1, H9, C4) |
| `20261013200002` | **Dispatcher alert visibility** — `dispatcher_alert_ids_for_hospital(p_hospital_id, p_limit)` (service-role only): a hospital's alerts plus destination-less requests within its own fleet's service radius (50 km default) (REP-017) |
| `20261013400001` | **Wait estimates** — `renumber_doctor_queue()` uses medians, ignores consults over 4 h, and computes `greatest(median wait, (position-1) * median consult)` instead of adding them (audit M9) |
| `20261031000001` | Queue fairness and wait estimate (2026-10-30 product research, defects #1/#2/#9): adds `appointments.left_queue_at`, `left_queue_reason`, `requeued_at`, `requeue_count` and `app_config.lab_return_credit_minutes`; new `return_to_queue(uuid)` SECURITY DEFINER function revoked from all client roles; `renumber_doctor_queue()` now orders by `COALESCE(requeued_at, checked_in_at)`, takes its consult median from finished consults only instead of everything under four hours, and conditions the clinic wait median on weekday × hour when the sample supports it. **Applied 2026-11-21**, on the explicit instruction its header asked for — it had been the one genuinely-unapplied migration in the repo, and `PATCH /api/appointments/[id]`'s `return_to_queue` action had been calling a function that did not exist |
| `20261121000001` | `get_doctor_queue` returns `checked_in_at`, `requeued_at` and `patient_dob`. The doctors app could show appointment times but not arrival times, so the one screen that decides who to call next could not say how long anyone had waited; age comes along because the v4 queue row reads "F. Balogun, 34". DROP + CREATE (42P13 — RETURNS TABLE cannot gain columns in place), body otherwise the live definition verbatim. Grants tightened: `anon`/PUBLIC lose EXECUTE, which they never needed since the function raises without `auth.uid()`. **Depends on `20261031000001`** for `requeued_at` |
| `20261121000002` | `get_my_crew_runs(p_limit)` — finished and cancelled runs a crew member personally worked. RLS on `transport_requests` shows crew only their *active* job, so a run became unreadable the moment it ended: no history, and a dispatch cancellation surfaced as the screen silently going blank. Attribution via `transport_events.actor_id`, like `get_my_crew_stats`, not via the assigned unit — several crew share one rig. Deliberately a function rather than a widened read policy, which would expose every run of every unit they had ever been rostered on |
| `20261121000003` | `appointments.end_time` + `set_appointment_end_time` BEFORE INSERT/UPDATE trigger, copying the window from the booked `time_slots` row, plus a backfill for existing bookings whose slot still exists. The window was never missing from the system — `time_slots` has carried `start_time`/`end_time` from the beginning — it just never reached the appointment, so every screen printed one instant and patients read it as an appointment time rather than the opening of an arrival window. NULL for walk-ins and any booking with no slot; screens fall back to the single time |
| `20261121000004` | `hospital_beds` (per-bed `status`: `free`/`occupied`/`cleaning`/`out_of_service`, `bed_type`, optional `clinic_id`/`ward`, `status_changed_at`) + `refresh_hospital_bed_space()` and a trigger that **derives** `hospitals.bed_space_status` from the beds. The one-word field keeps its meaning for every existing reader (patients, crews, dispatch) but stops being typed from memory. A hospital with no beds entered is untouched and keeps setting it by hand, so the table can be adopted one hospital at a time. `cleaning` is deliberately not `free`: a bed between patients is not one an ambulance can be sent to |
| `20261121000005` | `prescriptions` and `test_orders`, one row per drug and per investigation. `appointments` carried diagnosis/investigations/treatment_plan as three free-text fields, so the system knew nothing about what was actually ordered — not which drug, not for how long, not whether anybody dispensed it. Free-text `drug_name`/`test_name` on purpose: a formulary nobody maintains is worse than a field everybody can type into, and the value here is structure, not coding |
| `20261121000006` | `lab_results`, one row per analyte, `NOT NULL` FK to `test_orders` — a result cannot exist without the order that asked for it. Filing one closes its order (`status = 'resulted'`) by trigger, and `patient_id`/`hospital_id` are inherited from the order by trigger rather than trusted from the caller, since a mismatch there is a result filed against the wrong person. `flag` (`normal`/`low`/`high`/`critical`/`indeterminate`) is set by whoever reports the result; clients colour on it rather than parsing `reference_range`, because parsing "3.5-5.0" client-side is how a patient gets told they are fine when they are not |
| `20261121000007` | `user_devices` — where an account has been used, for the patient privacy screen. Explicitly **not** a session table: a row grants nothing and deleting one signs nothing out (ending other sessions is `signOut({ scope: 'others' })`, which is all-or-nothing). `install_id` is a random per-install value, never a hardware identifier, so it cannot be used to recognise a person across accounts. Own-rows-only RLS with no staff read path |
| `20261121000008` | `appointments.consultation_fee` — what a booking was quoted at, stamped at creation and never revised. Doctors' fees live on the doctor and change whenever they like, so any screen showing "the fee" against a past appointment was showing today's price for an agreement made at a different one. Not backfilled: today's fee is not evidence of what a past booking cost, and writing it in would manufacture a price history that never happened |
| `20261121000009` | `hospitals.allow_self_check_in` (default **false**) + `app_config.self_check_in_radius_m` (500). Lets a hospital opt into patients joining the queue from their own phone on arrival, via `POST /api/appointments/[id]/self-check-in`, which re-checks the opt-in, that the booking is the caller's own and for today, and that the phone is actually at the hospital. Default false because self check-in bypasses the desk, which is also where identity and payment are handled |
| `20261122000001` | **Three follow-ups found by checking the applied result against real data.** (1) `20261121000003`'s arrival window was inert: `time_slots` is EMPTY in production and not one appointment has a `slot_id`, because the booking grid is generated client-side and never writes a slot row — so `set_appointment_end_time` now falls back to `start_time + app_config.booking_window_minutes` (60), which is the granularity the booking screen actually offered, and backfills the existing rows. (2) `appointments.consultation_fee` is stamped by a trigger rather than sent by the client: a direct booking is inserted by the PATIENT's own session, so a client-supplied fee would be the person paying it choosing the price. Same reasoning as `fn_set_appointment_patient_id`. (3) `prescriptions`/`test_orders`/`lab_results` gain policies for DIRECT bookings — `20261121000005`'s doctor policies key on `doctor_id IN current_doctor_ids()`, which is NULL on a hospital-less appointment (it identifies its doctor by `doctor_user_id`), so an independent doctor could open the consultation plan and silently fail to prescribe anything |
| `20261124000001` | **Approvals nobody ever decided are closed out as `expired`.** A booking needing approval carried `approval_status = 'pending_approval'` until a human decided; nothing closed it out when the booking died some other way. `process_missed_appointments()` moves `status` to `no_show` and a patient cancelling moves it to `cancelled`, and neither touched `approval_status`. The hospital's "To approve" figure counts that column alone, so it kept reporting work that could not be done — 10 bookings here, the oldest from August, every one already cancelled or missed. Staff who tried were told the booking was no longer awaiting approval, and the figure did not move. Now: a `BEFORE UPDATE OF status` trigger (`expire_approval_on_close`) closes an undecided approval whenever the booking reaches `cancelled`/`no_show`/`completed`, from ANY writer; `expire_stale_approvals()` (cron 03:05, just behind the missed-appointment sweep, EXECUTE revoked from `public`/`anon`/`authenticated`) also closes one whose date has simply gone by; and the 10 existing rows were backfilled. `expired` is deliberately not `rejected`, which is a decision a hospital made and a patient was told about |
| `20261201000001` | **A patient may hold several live bookings, capped at 5.** `check_duplicate_active_booking()` (from `20260801000001`) allowed exactly one live non-emergency booking per patient per hospital -- per clinic at a `clinic_model = 'multi'` hospital -- on **any** date. Replaced by two separate guards, because it was conflating two different problems. (1) **Duplicate**: same patient, same hospital, same clinic, same date is refused. `IS NOT DISTINCT FROM` on `clinic_id` and `hospital_id`, since plain `=` is NULL on a clinic-less or hospital-less row and two such bookings would never have matched each other. (2) **Volume**: at most 5 live non-emergency bookings per patient across every hospital, counting only `appointment_date >= CURRENT_DATE` so a stale row awaiting the `process_missed_appointments` sweep cannot consume somebody's allowance. What the old rule blocked that it should not have: a course of treatment booked while this week's visit is still open; the doctor's follow-up button, since `POST /api/appointments/[id]/follow-up` inserts the next visit while the source appointment is still `in_progress`, so the trigger rejected it and the doctor got a raw Postgres exception at the end of a consult; and a second department or a second hospital entirely. Emergency bookings are exempt from both guards and keep the three-minute resubmit guard from `20260923000001`; unregistered walk-ins (`patient_id` null) are exempt from both. Adds the `SET search_path = public` the original lacked, and a partial index on `(patient_id, appointment_date)` for the volume count. **Not applied** -- written, typechecked and documented, awaiting approval (one database, and it is production) |
| `20261210000001` | **The database is UTC and every user is WAT, so ticking a care-plan task failed for the first hour of every Nigerian day.** `keepOccurrence` sends `care_plan_task_logs.done_on` as the DEVICE's local date -- correctly, since that is the day the dose belongs to -- and both INSERT policies checked it with `done_on BETWEEN current_date - 1 AND current_date`, a **UTC** window. Between 00:00 and 01:00 WAT the phone has rolled over and the database has not, so the app sent tomorrow's date by the server's reckoning and the row was refused: the patient saw `new row violates row-level security policy for table "care_plan_task_logs"`. Measured on production at 2026-12-09 23:12 UTC -- `current_date` `2026-12-09`, `(now() at time zone 'Africa/Lagos')::date` `2026-12-10`, the device's `2026-12-10` failing the old predicate and passing the new one. One hour in twenty-four, every day, and the worst hour to lose: somebody ticking a bedtime dose just after midnight is exactly who the feature is for, and it is invisible in daytime testing, which is why it shipped. Adds `public.queue_today()` (`STABLE`, **not** SECURITY DEFINER -- it reads the clock and touches no table, so there is no privilege to borrow; EXECUTE revoked from `PUBLIC`/`anon`, granted to `authenticated` and `service_role`) returning `(now() AT TIME ZONE 'Africa/Lagos')::date`, and recreates `patient ticks own care plan task` and `caregiver ticks client care plan task` against it. Africa/Lagos hardcoded is right rather than lazy: the whole country is UTC+1 with no daylight saving. Nothing is widened -- the window is still exactly today or yesterday, counted where the patient lives. The two DELETE policies keep `current_date` deliberately, being lower bounds only, which a device date running *ahead* of UTC satisfies more easily, not less. **Applied 2026-12-10** with explicit approval, via `scripts/apply-one-migration.sh`, holding `20261122000001` and `20261202000001` back; live policies were dumped first and matched their migration files exactly, so the recreation reverted no drift |
| `20261129000001` | **Care adherence becomes a monitored record, plus a caregiver account type.** Seven tables: `patient_readings` (BP, sugar, weight, temperature, pulse, SpO2 taken at home — the app had nowhere to put a number the patient measured themselves, which is why a plan could say "check your BP daily" and produce only tick boxes); `appointment_responses` + `appointments.attendance_intent` (the patient answering a reminder with coming / move it / not coming, reason optional); `appointment_reminders` (the ledger whose `UNIQUE (appointment_id, kind)` makes the reminder sweep idempotent — before this the app sent **no** appointment reminder at all); `care_progress_shares` + `care_progress_share_events` (scoped, accepted, revocable, expiring consent to show adherence to a named person, resolved by `patient_code`); `caregivers` + `caregiver_assignments` (a professional with several unrelated clients, as a membership table beside `doctors` and `hospital_admins`, since `users` has no `role` column). Also `care_plan_tasks.measure` (a task that asks for a number, not just a tick) and `care_plan_task_logs.reading_id` (the tick and the number as one event). **Caregiver reach is deliberately NOT `current_patient_ids()`** — that grants booking, paying and cancelling as the other person, which is right for a parent and a child and wrong for a home-care worker with eight clients; it gets `my_caregiver_client_ids()` / `my_caregiver_recordable_ids()` and per-table policies instead. The three `shared_care_*` SECURITY DEFINER functions return the schedule with task titles stripped, because adherence is derived from the plan and the narrowest share must not disclose that a task is called "Metformin 500mg". `due_appointment_reminders()` is `service_role` only. **Not applied** — written, typechecked and documented, awaiting approval (one database, and it is production) |
| `20261213000001` | **A booking from home no longer holds a place in the physical queue; a virtual consultation does.** Nigerian outpatient clinics are first-come-first-served: a patient who books at home joins the queue when they walk in, not when they book. The one exception is a virtual consultation, where there is nothing to walk into — so it holds its place from home, ordered by the time it was booked FOR. A 12:00 virtual consult therefore sits at 12:00: walk-ins arriving before 12:00 rank above it, those arriving after rank below. Replaces two functions from `20261031000001`. (1) The renumber trigger's queue day for a virtual booking is its `appointment_date`, not `check_in_date` (which a virtual patient never gets); its watch list gains `appointment_date, start_time, type`. (2) `renumber_doctor_queue`'s ordering key becomes one key chosen per row by visit type — `COALESCE(queue_rank_override, extract(epoch from COALESCE(requeued_at, CASE WHEN type = 'virtual' THEN (appointment_date + start_time) AT TIME ZONE 'Africa/Lagos' ELSE checked_in_at END)))` — and its membership arm admits `type = 'virtual' AND status = 'confirmed' AND appointment_date = p_check_in_date` alongside the physically-present rows. Only `confirmed` qualifies: a virtual booking still awaiting approval has not been promised a slot and must not hold one. A lab return (`requeued_at`) still wins, for either visit type. All median and estimate logic is carried over from `20261031000001` unchanged. **Applied 2026-12-13** and verified live: an 11:30 walk-in, a 12:00 virtual and a 12:30 walk-in came out 1, 2, 3 in that order |
| `20261213000002` | **A consultation record for every visit type, not just virtual.** `POST /api/appointments/[id]/plan` refused an in-person visit outright — a doctor could start a consultation, write it up, and be told the record was only for virtual consultations. Adds `appointments.presenting_complaints`, `past_history` and `current_medications`, all nullable. Deliberately nullable rather than `NOT NULL`: which fields a given visit type must have is a workflow rule, enforced in the route and the form, and a constraint here would break every existing row and every partial save. The route now accepts all three visit types and requires exactly three fields — presenting complaints, diagnosis and plan — telling the caller that "none" is an acceptable answer; home visits and virtual consultations additionally surface history and current medicines, which stay optional. **Applied 2026-12-13** |
| `20261213000003` | **Emergency bed space becomes two numbers, and the general bed board stops driving anything.** `hospitals.bed_space_status` was one of four words, and a patient in an emergency deciding whether to travel somewhere was being told "limited" — which is 3 beds at a 10-bed clinic and 300 at a 1000-bed one. Adds `hospitals.beds_free`, `beds_total` (both nullable; NULL means never reported, shown as "not reported" and never as zero) and `bed_space_reminder_minutes` (`NOT NULL DEFAULT 15`, CHECK in `(10, 15, 60, 120, 180, 300)` — the emergency desk picks how often it is prompted, and there is deliberately no "never" and no value above 5 h). CHECK constraints also refuse a negative count and `beds_free > beds_total`, which is a typo every time and the one that inflates a hospital in emergency search. `bed_space_status` keeps its meaning for every existing reader and is now DERIVED from the counts by a `BEFORE INSERT OR UPDATE OF beds_free, beds_total` trigger, using the same proportions `20261121000004` used (0 free → `none`, ≤10% → `very_limited`, ≤30% → `limited`, else `enough`), stamping `bed_space_updated_at` only when a count actually moves. A hospital that has not adopted the numbers keeps whatever it set by hand. Drops the `hospital_beds_refresh_space` trigger: two writers for one column is how a desk's entry silently reverts. `hospital_beds` itself and its rows are LEFT IN PLACE and marked deprecated — no app writes or reads it now. **Applied 2026-12-13**; derivation and all four constraints verified against the `TEST Hospital` fixture (2 of 10 → `limited`, 0 of 10 → `none`, 6 of 10 → `enough`, 1 of 10 → `very_limited`, 200 of 1000 → `limited`, i.e. the same answer as 2 of 10), then restored |
| `20261213000004` | `GRANT SELECT (bed_space_status, bed_space_updated_at, beds_free, beds_total) ON hospitals TO anon`. `20260726000004` replaced the table-level grant with a column allowlist and warned in its own comment that a later column is not added to it automatically — `bed_space_status`/`bed_space_updated_at` were added after it and never granted, and `20261213000003` had just added two more. Nothing was broken by that: every public read goes through `/api/public/hospitals` (service role) and the apps' direct-Supabase fallback runs as `authenticated`, which keeps table-level SELECT. This is so the anon fallback reports the same bed space as the cached route. `bed_space_reminder_minutes` is deliberately NOT granted — how often a desk is prompted is an internal operating setting, not something a patient should infer staffing from. **Applied 2026-12-13** |
| `20261213000005` | **A queue estimate before a doctor is assigned.** Position and wait came only from `renumber_doctor_queue`, which runs per doctor, so a patient checked in at an OPD with no doctor yet — the normal state, since "a doctor will be assigned when you arrive" is the model — had `queue_position` and `estimated_wait` both NULL and was shown nothing while standing in the waiting room. `estimate_unassigned_queue(p_hospital_id, p_check_in_date, p_clinic_id)` (SECURITY DEFINER, STABLE) returns `doctors_considered`, `min_position`, `max_position`, `estimated_wait_min`: the range is (fewest patients on any available doctor + 1) to (most + 1), so three doctors holding 10, 15 and 20 patients gives "between 11 and 21", and the wait is the mean across those doctors of their own queue length times their own median consult time, falling back to a hospital-wide median for a doctor with no finished consultations yet (without it one new doctor drags the average to zero in a full waiting room). "Available" means active, in the clinic when one is given, and either on duty or already holding patients — a doctor who forgot to flip their status still has real patients. Its live-load arms match `20261213000001` exactly, virtual holds included. EXECUTE revoked from `public`/`anon`/`authenticated`: it aggregates every doctor's load at a hospital, and a patient should learn their own estimate through their own appointment. Called only by `GET /api/appointments/[id]/queue-position`, which returns `unassigned: true` with the range in place of a single `currentPosition`. **Applied 2026-12-13** |
