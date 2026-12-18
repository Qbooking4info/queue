# Queue — Row Level Security Policies
**Updated:** October 2026 · All tables have RLS enabled · Service-role (admin) always bypasses RLS

Web API routes use `createAdminClient()` (service role key) and are **not affected by these policies**. Policies protect direct anon-key access — primarily from the mobile app and any unauthenticated requests.

---

## `users`
| Policy | Operation | Rule |
|---|---|---|
| Users can read own profile | SELECT | `auth_id = auth.uid()` |
| Users can insert own profile | INSERT | `auth_id = auth.uid()` |
| Users can update own profile | UPDATE | `auth_id = auth.uid()` |

---

## `dependents`
| Policy | Operation | Rule |
|---|---|---|
| Users can read own dependents | SELECT | `user_id = (SELECT id FROM users WHERE auth_id = auth.uid())` |
| Users can insert own dependents | INSERT | same |
| Users can update own dependents | UPDATE | same |
| Users can delete own dependents | DELETE | same |

---

## `user_insurance`
| Policy | Operation | Rule |
|---|---|---|
| Users can read own insurance | SELECT | `user_id IN (SELECT id FROM users WHERE auth_id = auth.uid())` |
| Users can insert own insurance | INSERT | same |
| Users can update own insurance | UPDATE | same |
| Users can delete own insurance | DELETE | same |

---

## `hospitals`
| Policy | Operation | Rule |
|---|---|---|
| Public can read active hospitals | SELECT | `true` (all rows readable) |

---

## `specialties`
| Policy | Operation | Rule |
|---|---|---|
| Public can read specialties | SELECT | `true` |

---

## `hospital_specialties`
| Policy | Operation | Rule |
|---|---|---|
| Public can read hospital specialties | SELECT | `true` |

---

## `doctors`
| Policy | Operation | Rule |
|---|---|---|
| Public can read active doctors | SELECT | `true` |

---

## `services`
| Policy | Operation | Rule |
|---|---|---|
| Public can read active services | SELECT | `true` |

---

## `hospital_operating_hours`
| Policy | Operation | Rule |
|---|---|---|
| Public can read operating hours | SELECT | `true` |

---

## `doctor_specialties`
| Policy | Operation | Rule |
|---|---|---|
| Public can read doctor specialties | SELECT | `true` |

---

## `time_slots`
| Policy | Operation | Rule |
|---|---|---|
| Public can read available slots | SELECT | `is_available = true` |
| Hospital admins manage slots | ALL | `hospital_id IN (SELECT hospital_id FROM hospital_admins WHERE user_id = ...)` |
| Patients can update own booked slot count | UPDATE | `is_available = true AND id IN (SELECT slot_id FROM appointments WHERE patient_id = ... AND status = 'pending')` |

> The slot UPDATE policy was tightened (migration `20260601020000`) so patients can only increment `booked_count` on a slot they hold a pending appointment for.

---

## `appointments`
*Re-checked against production 2026-10-13 (pg_policies). Patient writes are additionally constrained by guard triggers — see below.*

| Policy | Operation | Rule |
|---|---|---|
| appointments_patient_insert / patients_insert_own | INSERT | `patient_id IN (SELECT current_patient_ids())` |
| appointments_patient_select / patients_select_own | SELECT | `patient_id IN (SELECT current_patient_ids())` |
| appointments_patient_update | UPDATE | patient's own row in `pending`/`confirmed`; WITH CHECK allows the new row to be `cancelled` (20261013200001) |
| appointments_hospital_select / appointments_hospital_update | SELECT / UPDATE | active, non-crew `hospital_admins` of the row's hospital (20261013000009) |
| Front desk can manage clinic appointments | ALL | `clinic_admins` of the row's hospital |
| Doctors can read own appointments / own direct appointments | SELECT | `current_doctor_ids()` on `doctor_id`/`assigned_doctor_id`; `doctor_user_id` = caller |

**DB Triggers on this table (not RLS but enforced at DB level):**
- `appointment_status_guard` — BEFORE UPDATE; blocks status changes FROM `completed`, `cancelled`, `no_show`
- `enforce_plan_booking_limit` — BEFORE INSERT; rejects insert if hospital's active plan `max_monthly_bookings` is reached
- `guard_patient_appointment_insert` — BEFORE INSERT (20261013100002); for a patient-side PostgREST caller (not staff/doctor/service role): approval comes from `hospitals.approval_mode`, status forced to pending/confirmed, queue/consult/clinical fields nulled, `refund_pct` = 100
- `guard_patient_appointment_update` — BEFORE UPDATE (20261013100002, 20261013300001); a patient may only cancel; `refund_pct` is computed server-side on every patient cancel (>24h before the Lagos start → 100, else 50) and cannot be edited otherwise
- `a00_lock_patient_booking_slot` — BEFORE INSERT; advisory lock per (hospital or doctor, patient) so `enforce_no_duplicate_active_booking` can't be raced
- `end_virtual_session_on_terminal_appointment` — AFTER UPDATE OF status (20261013100001); completed/cancelled/no_show ends the call session

---
## `patient_medical_history`
| Policy | Operation | Rule |
|---|---|---|
| patients manage their own medical history | ALL | `patient_id IN (SELECT id FROM users WHERE auth_id = auth.uid())` |

> Table predates the migration history (no `CREATE TABLE` in `supabase/migrations/`), so this policy was applied directly against the project rather than via a tracked migration. Verified current as of 2026-07-26. The web dashboard reads/writes this table through the service-role client, which bypasses RLS regardless.

---

## `vitals_audit_log`
| Policy | Operation | Rule |
|---|---|---|
| Doctors can read appointment vitals | SELECT | `appointment_id IN (SELECT id FROM appointments WHERE doctor_id IN (SELECT id FROM doctors WHERE auth_user_id = auth.uid()) OR assigned_doctor_id IN (...))` |
| Front desk can read clinic vitals | SELECT | `appointment_id IN (SELECT id FROM appointments WHERE hospital_id IN (SELECT hospital_id FROM clinic_admins WHERE auth_user_id = auth.uid() AND is_active = true))` |

> RLS enabled, writes remain service-role only (append-only audit log). Policies applied directly against the project rather than via a tracked migration; verified current as of 2026-07-26.

---

## `reviews`
| Policy | Operation | Rule |
|---|---|---|
| Patients can read own reviews | SELECT | `patient_id = (SELECT id FROM users WHERE auth_id = auth.uid())` |
| Patients can create reviews | INSERT | patient must own the appointment AND appointment status must be `completed` |
| Hospital admins can read their hospital reviews | SELECT | `hospital_id IN (SELECT hospital_id FROM hospital_admins WHERE user_id = ...)` |
| Hospital admins can reply to reviews | UPDATE | hospital admin of that hospital; WITH CHECK locks all fields except `hospital_reply` and `replied_at` |

> One-review-per-appointment enforced by UNIQUE constraint `reviews_appointment_id_patient_id_key`.

---

## `notifications`
| Policy | Operation | Rule |
|---|---|---|
| Users can read own notifications | SELECT | `user_id = (SELECT id FROM users WHERE auth_id = auth.uid())` |
| Users can mark own notifications read | UPDATE | same |
| notifications_insert_own | INSERT | authenticated only, `user_id = (SELECT id FROM users WHERE auth_id = auth.uid())` — replaced the `WITH CHECK (true)` anon/authenticated policy (20261013000008); server code writes with the service role |

---

## `appointment_documents`
| Policy | Operation | Rule |
|---|---|---|
| Patients can read own appointment documents | SELECT | `appointment_id IN (SELECT id FROM appointments WHERE patient_id = ...)` |
| Hospital staff can upload appointment documents | INSERT | `appointment_id IN (SELECT id FROM appointments WHERE hospital_id IN (...hospital_admins...))` |
| Hospital staff can update appointment documents | UPDATE | same |
| Hospital staff can delete appointment documents | DELETE | same |

---

## `hospital_admins`
| Policy | Operation | Rule |
|---|---|---|
| Hospital members can read own hospital admins | SELECT | caller's `hospital_id` matches any of their own admin records |
| Users can read own admin record | SELECT | `user_id = (SELECT id FROM users WHERE auth_id = auth.uid())` |

---

## `hospital_subscriptions`
| Policy | Operation | Rule |
|---|---|---|
| Hospital admins can read own subscription | SELECT | `hospital_id IN (SELECT hospital_id FROM hospital_admins WHERE user_id = ...)` |

---

## `payments`
| Policy | Operation | Rule |
|---|---|---|
| Patients can read own payments | SELECT | `patient_id = (SELECT id FROM users WHERE auth_id = auth.uid())` |
| Hospital admins can read hospital payments | SELECT | `hospital_id IN (SELECT hospital_id FROM hospital_admins WHERE user_id = ...)` |

---

## `payouts`
| Policy | Operation | Rule |
|---|---|---|
| Hospital admins can read own payouts | SELECT | `hospital_id IN (SELECT hospital_id FROM hospital_admins WHERE user_id = ...)` |

---

## `virtual_sessions`
*Since 20261013100001 (applied 2026-10-13).*

| Policy | Operation | Rule |
|---|---|---|
| Patients can read own virtual sessions / virtual_sessions_select | SELECT | `appointment_id IN (SELECT id FROM appointments WHERE patient_id = ...)` |

- No staff policies: "Hospital staff can read hospital virtual sessions" and the production-only `virtual_sessions_hospital_select/insert/update` were dropped — they exposed Agora tokens and let admins overwrite or end sessions. Staff surfaces read through the service role (`/api/virtual`).
- Column privileges: `authenticated` may SELECT only `id, appointment_id, status, room_name, guest_token, started_at, ended_at, duration_secs, created_at` — **not `host_token`** (which is no longer stored). No client INSERT/UPDATE/DELETE. Realtime delivery to the patient was verified under these grants.

---

## `transport_requests`
*Since 20261013100001 (applied 2026-10-13). Not previously documented here.*

| Policy | Operation | Rule |
|---|---|---|
| Users can read own transport requests | SELECT | `requester_id` = caller |
| Crew can read active assigned job | SELECT | caller is on the current shift of `assigned_unit_id` and the job is active |
| Hospital staff can read inbound transports | SELECT | `destination_hospital_id` is the caller's hospital (non-crew `hospital_admins`, or `clinic_admins`) |

- No client INSERT/UPDATE/DELETE (privileges revoked): requests are created by `POST /api/transport/request` (service role) and cancelled through `cancel_my_transport()`.
- `unit_matches_status` allows cancelled statuses with or without a unit; `one_live_emergency_per_requester` (partial unique index) prevents two live SOS requests per requester.
- Dispatch/location functions (`record_unit_location`, `accept_dispatch_offer`, `get_request_pickup_latlng`, `rank_destination_hospitals`, sweepers) are service_role only (20261013000007).

---

## `emr_integrations`
| Policy | Operation | Rule |
|---|---|---|
| Hospital admins can read own EMR integration | SELECT | hospital admin with role `admin` or `owner` only |

---

## `subscription_plans`
| Policy | Operation | Rule |
|---|---|---|
| Public can read active subscription plans | SELECT | `is_active = true` |

---

## `availability_templates`
| Policy | Operation | Rule |
|---|---|---|
| Public can read availability templates | SELECT | `true` |
| Hospital admins manage availability templates | ALL | `doctor_id IN (SELECT id FROM doctors WHERE hospital_id IN (...hospital_admins...))` |

---

## `slot_overrides`
| Policy | Operation | Rule |
|---|---|---|
| Public can read slot overrides | SELECT | `true` |
| Hospital admins manage slot overrides | ALL | `doctor_id IN (SELECT id FROM doctors WHERE hospital_id IN (...hospital_admins...))` |

---

## `hospital_images`
| Policy | Operation | Rule |
|---|---|---|
| Public can read hospital images | SELECT | `true` |
| Hospital admins manage hospital images | ALL | hospital admin with role `admin` or `owner` only |

---

## `care_plans` *(`20261013000006`, `20261025000002`)*
| Policy | Operation | Rule |
|---|---|---|
| care plans readable by patient and hospital | SELECT | `patient_id IN (SELECT current_patient_ids())` **OR** `hospital_id IN (SELECT my_staff_hospital_ids())` |
| patient creates own goals | INSERT | `source = 'self'` AND `patient_id IN (SELECT current_patient_ids())` AND `hospital_id IS NULL` AND `doctor_id IS NULL` |
| patient edits own goals | UPDATE | `source = 'self'` AND own patient id (both USING and WITH CHECK) |
| patient deletes own goals | DELETE | `source = 'self'` AND own patient id |

A self-authored plan carries no `hospital_id` and no `doctor_id`, which the INSERT policy
requires. That keeps a patient's private goal out of a hospital's roster — and it means
**staff never see these at all**, because their read is scoped by hospital. A doctor will
not know their patient set them.

`source` is additionally immutable via trigger (`trg_care_plans_source_immutable`). The
UPDATE policy alone is not enough: its `WITH CHECK` only re-tests the *new* row, so without
the trigger a clinical plan could be flipped to `self` by anyone who can reach it, after
which the patient owns a plan their doctor wrote. Service-role callers bypass RLS but not
triggers, so the trigger also stops an API route reclassifying a plan by accident.

---

## `care_plan_tasks` *(`20261013000006`, `20261025000002`)*
| Policy | Operation | Rule |
|---|---|---|
| care plan tasks readable with their plan | SELECT | `plan_id IN (SELECT id FROM care_plans)` |
| patient adds own goal tasks | INSERT | `owns_self_care_plan(plan_id)` |
| patient edits own goal tasks | UPDATE | `owns_self_care_plan(plan_id)` (both USING and WITH CHECK) |
| patient deletes own goal tasks | DELETE | `owns_self_care_plan(plan_id)` |

The SELECT rule looks unbounded but is not: RLS applies inside the subquery too, so
`SELECT id FROM care_plans` returns only the plans this caller may already read. The write
policies are narrower than the read on purpose — a patient may read the tasks a doctor
wrote, and may not touch them.

`owns_self_care_plan(uuid)` is `SECURITY DEFINER`, `search_path = public`, revoked from
PUBLIC and granted to `authenticated` only.

---

## `care_plan_task_times` *(`20261025000001`)*
| Policy | Operation | Rule |
|---|---|---|
| patient reads own care plan times | SELECT | `owns_care_plan_task(task_id)` |
| patient sets own care plan times | INSERT | `owns_care_plan_task(task_id)` |
| patient changes own care plan times | UPDATE | `owns_care_plan_task(task_id)` (both) |
| patient clears own care plan times | DELETE | `owns_care_plan_task(task_id)` |

The times are the patient's own choice, so the patient manages all four operations — on
*any* of their tasks, prescribed or self-authored, which is the difference from
`care_plan_tasks` above. Scoped through the plan to that patient, so this cannot reach
somebody else's schedule.

`owns_care_plan_task(uuid)` is `SECURITY DEFINER`, `search_path = public`, revoked from
PUBLIC and granted to `authenticated` only.

---

## `care_plan_task_logs` *(`20261013000006`, `20261025000001`, `20261210000001`)*
| Policy | Operation | Rule |
|---|---|---|
| care plan logs readable with their plan | SELECT | `plan_id IN (SELECT id FROM care_plans)` |
| patient ticks own care plan task | INSERT | plan is `active` and the caller's own; `done_on` within the plan's `starts_on`..`ends_on`; `task_id` belongs to that plan; and `done_on` is today or yesterday **in Nigerian time** — `BETWEEN queue_today() - 1 AND queue_today()` |
| patient unticks own care plan task | DELETE | own plan **and** `done_on >= CURRENT_DATE - 1` |

Ticking is bounded to today or yesterday in both directions, so a patient cannot
retroactively manufacture — or erase — a month of adherence the hospital is reading.

### Why `queue_today()` and not `current_date` *(`20261210000001`)*

The database runs in **UTC**; every user is in **WAT (UTC+1)**. `keepOccurrence`
sends `done_on` as the *device's* local date, which is right — that is the day the
dose belongs to. Checking it against `current_date` compared a Nigerian date to a
UTC one, so for the first hour of every Nigerian day the app sent tomorrow's date
by the database's reckoning and **every tick was refused** with
`new row violates row-level security policy for table "care_plan_task_logs"`.

Measured on production at 2026-12-09 23:12 UTC: `current_date` was `2026-12-09`
while `(now() at time zone 'Africa/Lagos')::date` was `2026-12-10`.

`public.queue_today()` (STABLE, not SECURITY DEFINER, `EXECUTE` to `authenticated`
and `service_role`) returns `(now() AT TIME ZONE 'Africa/Lagos')::date`. Both
INSERT policies use it. **Use it anywhere a date sent by a device is compared
against "today".**

The DELETE policies keep `current_date` deliberately: they are lower bounds only,
and a device date runs at most a day *ahead* of UTC, never behind, so a lower
bound is satisfied more easily rather than less. The same holds for
`patient_readings`' `taken_on >= current_date - 7`.

---

## `hospital_beds` *(`20261121000004`, deprecated `20261213000003`)*
| Policy | Operation | Rule |
|---|---|---|
| Hospital staff manage own beds | ALL | active, non-`ambulance_crew` `hospital_admins` **or** `clinic_admins` of the row's hospital |

No patient or crew policy, deliberately. What those two need is the single
derived word on `hospitals.bed_space_status`, which they already read — not a
list of which bed is free in which ward.

**Deprecated (`20261213000003`).** The per-bed ward board is no longer written
or read by any app, and its `hospital_beds_refresh_space` trigger has been
dropped, so it no longer derives `hospitals.bed_space_status`. Emergency bed
space is now `hospitals.beds_free` / `hospitals.beds_total`, entered by the
emergency department. The table, its rows and the policy above are left in
place; nothing was migrated out of it.

### Emergency bed space on `hospitals` *(`20261213000003`, `20261213000004`)*

Who may write the counts is **not** an RLS rule — the write goes through
`PATCH /api/hospitals/[id]/bed-space` with the service role, which admits
`super_admin`, `hospital_admin`, and a `clinic_admin`/`front_desk` whose
`clinicId` is the hospital's `is_emergency` clinic (a single-clinic hospital
has no separate emergency clinic, so its desk qualifies). Staff of some other
clinic are refused, and the hospital app's recurring prompt applies the same
test client-side so nobody is ever shown a prompt they cannot answer.

Column grants to `anon` (`20261213000004`): `bed_space_status`,
`bed_space_updated_at`, `beds_free`, `beds_total`.
`bed_space_reminder_minutes` is deliberately **not** granted — how often a desk
is prompted is the hospital's internal operating setting, not something a
patient should be able to infer staffing from.

---

## `prescriptions`, `test_orders` *(`20261121000005`)*
| Policy | Operation | Rule |
|---|---|---|
| Patients read own … | SELECT | `patient_id IN (SELECT current_patient_ids())` |
| Doctors manage … on own appointments | ALL | `doctor_id IN (SELECT current_doctor_ids())` |
| Hospital staff manage own … | ALL | active, non-crew `hospital_admins` or `clinic_admins` of the row's hospital |

The same three audiences the appointment itself has, written the same way, so
there is one pattern to understand rather than three.

---

## `lab_results` *(`20261121000006`)*
| Policy | Operation | Rule |
|---|---|---|
| Patients read own results | SELECT | `patient_id IN (SELECT current_patient_ids())` |
| Ordering doctor reads results | SELECT | the row's `test_order_id` belongs to an order whose `doctor_id IN (SELECT current_doctor_ids())` |
| Hospital staff manage own results | ALL | hospital staff as above; the `WITH CHECK` is evaluated against the **order's** hospital, not the submitted `hospital_id`, which a trigger overwrites anyway |

The ordering doctor is read-only on purpose: a clinician does not amend a
laboratory's result from a consultation screen.

---

## `user_devices` *(`20261121000007`)*
| Policy | Operation | Rule |
|---|---|---|
| Users manage own devices | ALL | `user_id` = the caller |

Strictly own-rows. No staff or support read path — this is a privacy feature,
and a support console that can see where a patient has been signed in is the
opposite of one.

---

## Performance Indexes (added alongside RLS)

| Index | Table | Columns | Purpose |
|---|---|---|---|
| `idx_hospital_admins_user_hospital` | `hospital_admins` | `(user_id, hospital_id)` | Every admin RLS subquery |
| `idx_hospital_admins_hospital` | `hospital_admins` | `(hospital_id)` | Hospital-scoped lookups |
| `idx_hospitals_lat_lng` | `hospitals` | `(latitude, longitude)` WHERE both NOT NULL | Bounding-box spatial queries |
| `vitals_audit_log_appointment_idx` | `vitals_audit_log` | `(appointment_id, recorded_at DESC)` | Vitals history lookups |

---

## Adherence, Readings & Sharing *(migration `20261129000001`, Nov 2026 — NOT YET APPLIED)*

### `patient_readings`

Four readers, named as four separate policies rather than one OR-chain, so revoking one later
does not mean re-deriving the other three.

| Policy | Cmd | Who |
|---|---|---|
| `readings readable by owner` | SELECT | `patient_id IN current_patient_ids()` — the patient and their caretaker |
| `readings readable by caregiver` | SELECT | `patient_id IN my_caregiver_client_ids()` |
| `readings readable by share` | SELECT | `patient_id IN shared_with_me('adherence_readings')` — the **middle** rung, so a peer who can see "6 of 7 days kept" cannot see a blood pressure |
| `readings readable by treating hospital` | SELECT | staff of a hospital with an **active care plan** for this patient, or the doctor on a **live appointment** with them. Scoped to the clinical relationship, not the hospital at large: a 400-staff hospital must not have 400 people able to read the home blood sugars of everyone who ever booked |
| `patient records own reading` | INSERT | `patient_id IN current_patient_ids()` |
| `caregiver records client reading` | INSERT | `patient_id IN my_caregiver_recordable_ids()` — the `monitor_record` scope only |
| `patient corrects own reading` | UPDATE | own, and `taken_on >= current_date - 7`. A mistyped reading has to be correctable or the graph it distorts is permanent; the window keeps it a correction rather than a rewrite of history |
| `patient deletes own reading` | DELETE | same bounds |

`patient_reading_stamp` (BEFORE INSERT, SECURITY DEFINER) sets `recorded_by` and `source`
from the session. A caregiver's entry marked `patient` would misattribute a reading in
somebody's medical record, so the client never supplies either.

### `care_plan_task_logs` / `care_plans` — the caregiver's additions

| Policy | Cmd | Who |
|---|---|---|
| `caregiver ticks client care plan task` | INSERT | `my_caregiver_recordable_ids()`, active plan, its own task, today or yesterday — the same bounds the patient's own policy uses, and since `20261210000001` the same `queue_today()` window |
| `caregiver unticks client care plan task` | DELETE | same, `done_on >= current_date - 1` |
| `care plans readable by caregiver` | SELECT | `my_caregiver_client_ids()` **or** `shared_with_me('full')`. `adherence` and `adherence_readings` deliberately cannot read the plan: a task titled "Metformin 500mg, morning" names the diagnosis |

`care_plan_tasks` and `care_plan_task_logs` already have "readable with their plan" policies
that defer to `care_plans`' own RLS, so the policy above reaches them without a second one.

### `appointment_responses`

| Policy | Cmd | Who |
|---|---|---|
| `appointment responses readable by patient` | SELECT | `appointment_id IN (SELECT id FROM appointments)` — `appointments`' own RLS applies, so staff see their hospital's and the patient sees their own |
| `patient answers own appointment` | INSERT | own upcoming, non-terminal appointment only |

`appointment_response_stamp` (BEFORE INSERT, SECURITY DEFINER) sets `responded_by` from the
session; without it the column is a free-text claim about who answered.
`stamp_attendance_intent` (AFTER INSERT) copies the latest answer onto the appointment.

### `appointment_reminders`

**RLS enabled, no policy, no grant.** Service-role sweep only, by omission — it is a delivery
ledger, not patient-facing.

### `care_progress_shares` / `care_progress_share_events`

| Policy | Cmd | Who |
|---|---|---|
| `shares readable by both sides` | SELECT | the patient (via `current_patient_ids()`) **or** the recipient. The patient needs their list of who can see them; the recipient needs their list of invitations |
| `share events readable by both sides` | SELECT | same |

**No INSERT or UPDATE policy.** Every write goes through `/api/care-shares`, same trust model
as dependent linking, because two of the rules are not row predicates: the six-character code
lookup has to be rate-limited or the endpoint enumerates account names from a 31-character
alphabet, and the recipient must never be able to widen their own scope.

### `caregivers` / `caregiver_assignments`

| Policy | Cmd | Who |
|---|---|---|
| `caregiver reads own record` | SELECT | `user_id` = caller |
| `client reads their caregiver` | SELECT | the caregiver of any of the caller's `pending`/`active` assignments — a client has to be able to see the name, the stated qualification and whether anybody verified it, or the assignment is a row they cannot evaluate |
| `assignments readable by both sides` | SELECT | the client, or the caregiver behind the row |

Writes go through `/api/caregiver/*` for the same reason the shares do.

### New SECURITY DEFINER functions

Every one is `REVOKE ALL … FROM PUBLIC, anon` first. `due_appointment_reminders(int)` is
additionally revoked from `authenticated` and granted to `service_role` alone, because it
reads across every patient's appointments.

| Function | Grant |
|---|---|
| `my_caregiver_client_ids()`, `my_caregiver_recordable_ids()`, `am_i_caregiver()` | `authenticated` (RLS policies evaluate as the caller, so they must be executable by it) |
| `shared_with_me(text)` | `authenticated`. Applies `expires_at > now()` itself, so an expired share is refused even if no sweep has flipped its status |
| `may_see_adherence(uuid)` | `authenticated` |
| `shared_care_schedule(uuid)`, `shared_care_times(uuid)`, `shared_care_logs(uuid, date)` | `authenticated`. Gated on `may_see_adherence()`; return the schedule **without titles** |
| `due_appointment_reminders(int)` | **`service_role` only** |
| `estimate_unassigned_queue(uuid, date, uuid)` *(`20261213000005`)* | **`service_role` only** — `REVOKE ALL … FROM public, anon, authenticated`. It aggregates every doctor's live load at a hospital; a patient learns their own estimate through `GET /api/appointments/[id]/queue-position` on their own appointment, not by querying any hospital's board |
