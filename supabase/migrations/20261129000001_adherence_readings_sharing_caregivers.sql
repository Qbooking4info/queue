-- Care adherence as a monitored thing, not a checklist.
--
-- Everything here serves one product change: a care plan stops being a list the
-- patient remembers to open and becomes a record that accumulates, can be
-- graphed, can be shared with somebody who will act on it, and can be kept by
-- a caregiver on behalf of a client who cannot keep it themselves.
--
-- Five additions, each resting on what already exists rather than beside it:
--
--   1. patient_readings        -- the numbers a patient takes at home (BP,
--                                 blood sugar, weight, temperature), which the
--                                 app has never had anywhere to put. Distinct
--                                 from vitals_audit_log, which is one
--                                 appointment's clinician-taken, immutable set.
--   2. care_plan_tasks.measure -- turns a task from "tick it" into "tick it and
--                                 tell me the number", which is what makes the
--                                 floating prompt able to ask for a reading.
--   3. appointment_responses   -- the patient answering a reminder: coming,
--                                 needs to move it, not coming. With the reason
--                                 optional, because a required reason is a
--                                 field people lie in.
--   4. care_progress_shares    -- consent to show adherence to a named person.
--                                 Scoped, accepted, revocable, and expiring,
--                                 because a share nobody can remember making
--                                 is not consent.
--   5. caregivers / caregiver_assignments
--                              -- a new kind of account: a professional with
--                                 several unrelated clients. Modelled as a
--                                 membership table the way doctors and
--                                 hospital_admins are, because users has no
--                                 role column and inventing one would put two
--                                 competing answers in the schema.
--
-- What this migration deliberately does NOT do: extend current_patient_ids()
-- to cover a caregiver's clients. That function is what lets a caretaker book,
-- pay and cancel AS the dependent, and a home-care worker monitoring eight
-- people must not silently acquire that. Caregiver reach is its own function
-- with its own policies, listed table by table.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Readings the patient takes at home
-- ─────────────────────────────────────────────────────────────────────────────

-- Stored as kind + value (+ a second value, for the only measure that needs
-- two) rather than one column per measure. The floating prompt that asks for a
-- reading is generated from care_plan_tasks.measure, so adding "pulse" has to
-- be a new enum member and nothing else; a column-per-measure table would make
-- it a migration, a type change and a form change every time.
CREATE TABLE IF NOT EXISTS public.patient_readings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('bp', 'blood_sugar', 'weight', 'temperature', 'pulse', 'spo2')),

  -- The primary number. For 'bp' this is systolic; value2 carries diastolic.
  value       numeric(6,2) NOT NULL,
  value2      numeric(6,2),

  -- Carried on the row rather than inferred from kind: a patient who measures
  -- sugar in mmol/L must not have it read back as mg/dL by a screen that
  -- assumed the Nigerian clinical default. Wrong units on a blood sugar is a
  -- clinical error, not a display bug.
  unit        text NOT NULL CHECK (unit IN ('mmHg', 'mg/dL', 'mmol/L', 'kg', 'degC', 'bpm', '%')),

  taken_at    timestamptz NOT NULL DEFAULT now(),
  -- The patient's local calendar day, supplied by the client. The graph is a
  -- day-by-day one, and deriving the day from taken_at at read time would move
  -- an 11pm reading into tomorrow for anyone the server disagrees with.
  taken_on    date NOT NULL DEFAULT current_date,

  note        text CHECK (note IS NULL OR length(note) <= 500),

  -- The care-plan occurrence this reading answers, when it came from one. Null
  -- for a reading the patient took off their own bat, which is still worth
  -- keeping.
  task_id     uuid REFERENCES public.care_plan_tasks(id) ON DELETE SET NULL,

  recorded_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  source      text NOT NULL DEFAULT 'patient' CHECK (source IN ('patient', 'caregiver', 'clinician')),
  created_at  timestamptz NOT NULL DEFAULT now(),

  -- Range guards per measure. These are not clinical reference ranges -- they
  -- are the bounds outside which the number is a typo, and letting a
  -- transposed "1620/80" into a trend graph makes every other point unreadable.
  CONSTRAINT patient_readings_in_range CHECK (
    CASE kind
      WHEN 'bp'          THEN value BETWEEN 40 AND 300 AND value2 IS NOT NULL AND value2 BETWEEN 20 AND 200 AND value2 < value
      WHEN 'blood_sugar' THEN value > 0 AND value <= 1000 AND value2 IS NULL
      WHEN 'weight'      THEN value BETWEEN 1 AND 400 AND value2 IS NULL
      WHEN 'temperature' THEN value BETWEEN 25 AND 45 AND value2 IS NULL
      WHEN 'pulse'       THEN value BETWEEN 20 AND 250 AND value2 IS NULL
      WHEN 'spo2'        THEN value BETWEEN 50 AND 100 AND value2 IS NULL
    END
  ),
  -- A unit that does not belong to the measure is the same class of error as a
  -- number out of range, and is caught the same way.
  CONSTRAINT patient_readings_unit_matches_kind CHECK (
    CASE kind
      WHEN 'bp'          THEN unit = 'mmHg'
      WHEN 'blood_sugar' THEN unit IN ('mg/dL', 'mmol/L')
      WHEN 'weight'      THEN unit = 'kg'
      WHEN 'temperature' THEN unit = 'degC'
      WHEN 'pulse'       THEN unit = 'bpm'
      WHEN 'spo2'        THEN unit = '%'
    END
  ),
  -- Nothing dated in the future: a reading cannot have been taken tomorrow, and
  -- one that claims to have been drags the graph's axis out with it.
  CONSTRAINT patient_readings_not_future CHECK (taken_on <= current_date + 1)
);

COMMENT ON TABLE public.patient_readings IS
  'Measurements taken at home by the patient or their caregiver. Separate from '
  'vitals_audit_log, which is one appointment''s clinician-taken set and is '
  'immutable; these are the patient''s own series, editable by them, and are '
  'what the adherence graph and the care-progress share expose.';

-- The two reads that exist: one patient''s series of one measure over a window
-- (the graph), and the latest of everything (the tile).
CREATE INDEX IF NOT EXISTS patient_readings_patient_kind_idx
  ON public.patient_readings (patient_id, kind, taken_on DESC);
CREATE INDEX IF NOT EXISTS patient_readings_task_idx
  ON public.patient_readings (task_id) WHERE task_id IS NOT NULL;

-- A tick can now carry the number that was entered with it, so the graph of
-- consistency and the graph of values come from one event rather than two rows
-- nobody joined.
ALTER TABLE public.care_plan_task_logs
  ADD COLUMN IF NOT EXISTS reading_id uuid REFERENCES public.patient_readings(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.care_plan_task_logs.reading_id IS
  'The reading entered when this occurrence was ticked, for a task whose '
  'measure asks for one. Null for a plain tick.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. A task that asks for a number
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.care_plan_tasks
  ADD COLUMN IF NOT EXISTS measure text
    CHECK (measure IS NULL OR measure IN ('bp', 'blood_sugar', 'weight', 'temperature', 'pulse', 'spo2'));

COMMENT ON COLUMN public.care_plan_tasks.measure IS
  'What reading this task asks for. Null is a plain tick ("take the tablet"); '
  'set, the prompt asks for the number too ("check your BP"), and the tick is '
  'only accepted with a reading attached.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. The patient answering an appointment reminder
-- ─────────────────────────────────────────────────────────────────────────────

-- A table rather than a column, because the answer changes: somebody says they
-- are coming two days out and asks to move it the next morning, and the front
-- desk needs to see that it changed, not just what it changed to.
CREATE TABLE IF NOT EXISTS public.appointment_responses (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  responded_by   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  intent         text NOT NULL CHECK (intent IN ('attending', 'reschedule', 'not_attending')),
  -- Optional on purpose. A mandatory reason produces a field full of "." and
  -- tells the clinic nothing; an optional one that is filled in is worth
  -- reading.
  reason         text CHECK (reason IS NULL OR length(reason) <= 500),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointment_responses_appt_idx
  ON public.appointment_responses (appointment_id, created_at DESC);

-- Denormalised onto the appointment so the front desk's queue and the day list
-- can show it without a per-row subquery, the same way end_time and the
-- referring hospital's name already are. The history stays in the table above;
-- this is only the current answer.
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS attendance_intent text
    CHECK (attendance_intent IS NULL OR attendance_intent IN ('attending', 'reschedule', 'not_attending'));
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS attendance_intent_at timestamptz;

COMMENT ON COLUMN public.appointments.attendance_intent IS
  'The patient''s latest answer to the reminder, stamped by a trigger from '
  'appointment_responses. Null means they have not answered, which is NOT the '
  'same as "not coming" and must not be shown as it.';

CREATE OR REPLACE FUNCTION public.stamp_attendance_intent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE appointments
     SET attendance_intent = NEW.intent,
         attendance_intent_at = NEW.created_at
   WHERE id = NEW.appointment_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stamp_attendance_intent ON public.appointment_responses;
CREATE TRIGGER trg_stamp_attendance_intent
  AFTER INSERT ON public.appointment_responses
  FOR EACH ROW EXECUTE FUNCTION public.stamp_attendance_intent();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Reminders that actually go out
-- ─────────────────────────────────────────────────────────────────────────────

-- The ledger of what was sent, which is what makes the sweep idempotent. The
-- unique index is the whole mechanism: a sweep that runs twice, or two sweeps
-- that overlap, cannot send the same reminder twice because the second insert
-- loses.
CREATE TABLE IF NOT EXISTS public.appointment_reminders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id  uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  -- Two days out, the day before, and the morning of. "At least once a day"
  -- from two days before, which is three sends for a booking made in advance
  -- and fewer for one made late.
  kind            text NOT NULL CHECK (kind IN ('t_minus_2', 't_minus_1', 'day_of')),
  sent_at         timestamptz NOT NULL DEFAULT now(),
  sent_via        text[] NOT NULL DEFAULT '{}',
  notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  CONSTRAINT appointment_reminders_once UNIQUE (appointment_id, kind)
);

CREATE INDEX IF NOT EXISTS appointment_reminders_sent_idx
  ON public.appointment_reminders (sent_at DESC);

/**
 * The reminders that are due to go out right now.
 *
 * Which appointments: upcoming, not cancelled, not already answered with
 * "not attending" -- reminding somebody about a visit they have told you they
 * are not coming to is how an app teaches people to ignore it.
 *
 * Returns rows for the sweep route to deliver. It does not send anything and it
 * does not write the ledger: the route does both, and only writes the ledger
 * after a channel actually succeeded, so a failed send is retried on the next
 * run instead of being recorded as delivered.
 *
 * SECURITY DEFINER because it reads across every patient's appointments, and
 * revoked from every client role for exactly that reason -- only the
 * service-role sweep calls it.
 */
CREATE OR REPLACE FUNCTION public.due_appointment_reminders(p_limit int DEFAULT 200)
RETURNS TABLE (
  appointment_id uuid,
  patient_id     uuid,
  kind           text,
  appt_date      date,
  start_time     time,
  end_time       time,
  hospital_name  text,
  already_answered boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH candidate AS (
    SELECT a.id,
           a.patient_id,
           a.appointment_date,
           a.start_time,
           a.end_time,
           h.name AS hospital_name,
           a.attendance_intent,
           (a.appointment_date - current_date) AS days_away
      FROM appointments a
      LEFT JOIN hospitals h ON h.id = a.hospital_id
     WHERE a.appointment_date BETWEEN current_date AND current_date + 2
       AND a.status NOT IN ('cancelled', 'completed', 'no_show')
       AND COALESCE(a.attendance_intent, '') <> 'not_attending'
  )
  SELECT c.id,
         c.patient_id,
         CASE c.days_away WHEN 2 THEN 't_minus_2' WHEN 1 THEN 't_minus_1' ELSE 'day_of' END,
         c.appointment_date,
         c.start_time,
         c.end_time,
         c.hospital_name,
         c.attendance_intent IS NOT NULL
    FROM candidate c
   WHERE NOT EXISTS (
     SELECT 1 FROM appointment_reminders r
      WHERE r.appointment_id = c.id
        AND r.kind = CASE c.days_away WHEN 2 THEN 't_minus_2' WHEN 1 THEN 't_minus_1' ELSE 'day_of' END
   )
   ORDER BY c.appointment_date, c.start_time NULLS LAST
   LIMIT GREATEST(1, LEAST(1000, p_limit));
$$;

REVOKE ALL ON FUNCTION public.due_appointment_reminders(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.due_appointment_reminders(int) TO service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Sharing progress with a named person
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.care_progress_shares (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,

  -- Three rungs, narrowest first. 'adherence' is a percentage and a streak and
  -- nothing else, which is what you can safely show a peer in a support group.
  -- 'readings' adds the numbers. 'full' adds the plan's contents -- the task
  -- titles, which name the medication and therefore the condition.
  scope         text NOT NULL DEFAULT 'adherence'
                  CHECK (scope IN ('adherence', 'adherence_readings', 'full')),

  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'active', 'declined', 'revoked', 'expired')),

  -- What the recipient is to the patient, for the patient's own list. Not a
  -- permission: a recipient marked 'doctor' gets no more than the scope says.
  relation      text CHECK (relation IS NULL OR relation IN ('doctor', 'caregiver', 'patient', 'family', 'other')),

  invited_at    timestamptz NOT NULL DEFAULT now(),
  accepted_at   timestamptz,
  ended_at      timestamptz,
  ended_by      uuid REFERENCES public.users(id) ON DELETE SET NULL,

  -- A share expires unless renewed. The alternative -- running until revoked --
  -- means the share made for one admission is still live two years later, and
  -- nobody remembers it exists to revoke it.
  expires_at    timestamptz NOT NULL DEFAULT (now() + interval '90 days'),

  note          text CHECK (note IS NULL OR length(note) <= 300),
  created_at    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT care_progress_shares_not_self CHECK (patient_id <> recipient_id)
);

COMMENT ON TABLE public.care_progress_shares IS
  'One patient''s consent to show their adherence to one named person. Created '
  'pending by the patient against the recipient''s patient_code; the recipient '
  'must accept before anything is readable. Either side can end it, and it '
  'expires on its own.';

-- One live share per pair. A second invitation while one is pending or active
-- would leave two rows with different scopes and no answer to which wins.
CREATE UNIQUE INDEX IF NOT EXISTS care_progress_shares_one_live
  ON public.care_progress_shares (patient_id, recipient_id)
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS care_progress_shares_recipient_idx
  ON public.care_progress_shares (recipient_id, status);

-- Every change of state, kept even after the share itself is deleted with the
-- user. Consent that cannot be audited afterwards is indistinguishable from no
-- consent, and this is health data leaving the patient's own record.
CREATE TABLE IF NOT EXISTS public.care_progress_share_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id   uuid REFERENCES public.care_progress_shares(id) ON DELETE SET NULL,
  patient_id uuid,
  recipient_id uuid,
  event      text NOT NULL CHECK (event IN ('invited', 'accepted', 'declined', 'revoked', 'expired', 'scope_changed')),
  scope      text,
  actor_id   uuid,
  at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS care_progress_share_events_share_idx
  ON public.care_progress_share_events (share_id, at DESC);

CREATE OR REPLACE FUNCTION public.log_care_progress_share_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ev text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    ev := 'invited';
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    ev := CASE NEW.status
            WHEN 'active'   THEN 'accepted'
            WHEN 'declined' THEN 'declined'
            WHEN 'revoked'  THEN 'revoked'
            WHEN 'expired'  THEN 'expired'
            ELSE NULL END;
  ELSIF NEW.scope IS DISTINCT FROM OLD.scope THEN
    ev := 'scope_changed';
  END IF;

  IF ev IS NULL THEN RETURN NEW; END IF;

  INSERT INTO care_progress_share_events (share_id, patient_id, recipient_id, event, scope, actor_id)
  VALUES (NEW.id, NEW.patient_id, NEW.recipient_id, ev, NEW.scope,
          (SELECT id FROM users WHERE auth_id = auth.uid()));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_care_progress_share_event ON public.care_progress_shares;
CREATE TRIGGER trg_log_care_progress_share_event
  AFTER INSERT OR UPDATE ON public.care_progress_shares
  FOR EACH ROW EXECUTE FUNCTION public.log_care_progress_share_event();

/**
 * The patients whose progress the caller may read, at or above a given scope.
 *
 * An expired share is treated as ended here rather than waiting for a sweep to
 * flip its status, so the expiry holds even if no sweep ever runs. That matters:
 * the status column is a convenience for listing, and this function is the
 * access decision.
 */
CREATE OR REPLACE FUNCTION public.shared_with_me(p_min_scope text DEFAULT 'adherence')
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.patient_id
    FROM care_progress_shares s
    JOIN users me ON me.id = s.recipient_id
   WHERE me.auth_id = auth.uid()
     AND s.status = 'active'
     AND s.expires_at > now()
     AND CASE p_min_scope
           WHEN 'full'               THEN s.scope = 'full'
           WHEN 'adherence_readings' THEN s.scope IN ('adherence_readings', 'full')
           ELSE true
         END;
$$;

REVOKE ALL ON FUNCTION public.shared_with_me(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_with_me(text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. The caregiver account
-- ─────────────────────────────────────────────────────────────────────────────

-- A membership table, like doctors and hospital_admins, because users has no
-- role column and adding one would create a second competing answer to "what
-- is this account". Having a row here IS being a caregiver.
CREATE TABLE IF NOT EXISTS public.caregivers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,

  -- The ID a client types to invite them, or they quote to a client. Same shape
  -- and same unambiguous alphabet as doctor_code and patient_code, kept as its
  -- own column for the same reason those two are separate: three identifiers
  -- that happen to share a generator are still three identifiers.
  caregiver_code text NOT NULL UNIQUE,

  kind          text NOT NULL DEFAULT 'professional'
                  CHECK (kind IN ('professional', 'family')),
  qualification text CHECK (qualification IS NULL OR length(qualification) <= 160),
  -- Nothing in this migration verifies a licence. The column records whether
  -- somebody did, so a screen can say "unverified" honestly rather than
  -- implying a check that never happened.
  verification  text NOT NULL DEFAULT 'unverified'
                  CHECK (verification IN ('unverified', 'pending', 'verified', 'rejected')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.generate_caregiver_code() RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no I, L, O, 0, 1
  code text;
BEGIN
  LOOP
    code := '';
    FOR i IN 1..6 LOOP
      code := code || substr(chars, floor(random() * length(chars))::int + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM caregivers WHERE caregiver_code = code);
  END LOOP;
  RETURN code;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_caregiver_code() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.caregiver_code IS NULL THEN NEW.caregiver_code := generate_caregiver_code(); END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_caregiver_code ON public.caregivers;
CREATE TRIGGER trg_set_caregiver_code BEFORE INSERT ON public.caregivers
  FOR EACH ROW EXECUTE FUNCTION public.set_caregiver_code();

-- One caregiver to one client. Either side may propose it; it is not live until
-- the other accepts, and the client is always the one who can end it.
CREATE TABLE IF NOT EXISTS public.caregiver_assignments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caregiver_id  uuid NOT NULL REFERENCES public.caregivers(id) ON DELETE CASCADE,
  client_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,

  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'active', 'declined', 'ended')),

  -- Whether the caregiver may only watch, or may also tick tasks and enter
  -- readings on the client's behalf. The second is the point of the role for a
  -- bedbound client, and is wrong for a relative who should not be filling in
  -- somebody else's record.
  scope         text NOT NULL DEFAULT 'monitor'
                  CHECK (scope IN ('monitor', 'monitor_record')),

  invited_by    text NOT NULL CHECK (invited_by IN ('caregiver', 'client')),
  relationship  text CHECK (relationship IS NULL OR length(relationship) <= 80),
  note          text CHECK (note IS NULL OR length(note) <= 300),

  invited_at    timestamptz NOT NULL DEFAULT now(),
  accepted_at   timestamptz,
  ended_at      timestamptz,
  ended_by      uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS caregiver_assignments_one_live
  ON public.caregiver_assignments (caregiver_id, client_id)
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS caregiver_assignments_caregiver_idx
  ON public.caregiver_assignments (caregiver_id, status);
CREATE INDEX IF NOT EXISTS caregiver_assignments_client_idx
  ON public.caregiver_assignments (client_id, status);

/**
 * The clients the caller is an active caregiver for.
 *
 * Deliberately NOT folded into current_patient_ids(). That function grants the
 * standing to book, pay for and cancel appointments as the other person, which
 * is right for a parent and their child and wrong for a home-care worker with
 * eight unrelated clients. Caregiver reach is granted table by table, below,
 * and is read-only unless the assignment says monitor_record.
 */
CREATE OR REPLACE FUNCTION public.my_caregiver_client_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.client_id
    FROM caregiver_assignments a
    JOIN caregivers c ON c.id = a.caregiver_id AND c.is_active
    JOIN users me ON me.id = c.user_id
   WHERE me.auth_id = auth.uid()
     AND a.status = 'active';
$$;

REVOKE ALL ON FUNCTION public.my_caregiver_client_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_caregiver_client_ids() TO authenticated;

/** The subset of those clients whose record the caller may also write to. */
CREATE OR REPLACE FUNCTION public.my_caregiver_recordable_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.client_id
    FROM caregiver_assignments a
    JOIN caregivers c ON c.id = a.caregiver_id AND c.is_active
    JOIN users me ON me.id = c.user_id
   WHERE me.auth_id = auth.uid()
     AND a.status = 'active'
     AND a.scope = 'monitor_record';
$$;

REVOKE ALL ON FUNCTION public.my_caregiver_recordable_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_caregiver_recordable_ids() TO authenticated;

/** True when the caller has an active caregiver account. For the app's mode switch. */
CREATE OR REPLACE FUNCTION public.am_i_caregiver()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM caregivers c JOIN users u ON u.id = c.user_id
     WHERE u.auth_id = auth.uid() AND c.is_active
  );
$$;

REVOKE ALL ON FUNCTION public.am_i_caregiver() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.am_i_caregiver() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Row level security
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.patient_readings            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_responses       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_reminders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_progress_shares        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_progress_share_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caregivers                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caregiver_assignments       ENABLE ROW LEVEL SECURITY;

-- ── patient_readings ─────────────────────────────────────────────────────────
-- Four kinds of reader, each named separately rather than collapsed into one
-- OR-chain, so revoking one later does not mean re-deriving the other three.

DROP POLICY IF EXISTS "readings readable by owner" ON public.patient_readings;
CREATE POLICY "readings readable by owner" ON public.patient_readings
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.current_patient_ids()));

DROP POLICY IF EXISTS "readings readable by caregiver" ON public.patient_readings;
CREATE POLICY "readings readable by caregiver" ON public.patient_readings
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.my_caregiver_client_ids()));

-- Readings are the middle rung of consent, so 'adherence' alone does not reach
-- them: a peer who can see that you kept 6 of 7 days cannot see your blood
-- pressure.
DROP POLICY IF EXISTS "readings readable by share" ON public.patient_readings;
CREATE POLICY "readings readable by share" ON public.patient_readings
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.shared_with_me('adherence_readings')));

DROP POLICY IF EXISTS "patient records own reading" ON public.patient_readings;
CREATE POLICY "patient records own reading" ON public.patient_readings
  FOR INSERT TO authenticated
  WITH CHECK (patient_id IN (SELECT public.current_patient_ids()));

DROP POLICY IF EXISTS "caregiver records client reading" ON public.patient_readings;
CREATE POLICY "caregiver records client reading" ON public.patient_readings
  FOR INSERT TO authenticated
  WITH CHECK (patient_id IN (SELECT public.my_caregiver_recordable_ids()));

-- A mistyped reading has to be correctable, or the graph it distorts is
-- permanent. Bounded to the owner and to a recent window, so this is a
-- correction and not a rewrite of history.
DROP POLICY IF EXISTS "patient corrects own reading" ON public.patient_readings;
CREATE POLICY "patient corrects own reading" ON public.patient_readings
  FOR UPDATE TO authenticated
  USING (patient_id IN (SELECT public.current_patient_ids()) AND taken_on >= current_date - 7)
  WITH CHECK (patient_id IN (SELECT public.current_patient_ids()));

DROP POLICY IF EXISTS "patient deletes own reading" ON public.patient_readings;
CREATE POLICY "patient deletes own reading" ON public.patient_readings
  FOR DELETE TO authenticated
  USING (patient_id IN (SELECT public.current_patient_ids()) AND taken_on >= current_date - 7);

-- Stamp who recorded it and from which side, from the session rather than the
-- client: a caregiver's entry marked 'patient' would misattribute a reading in
-- somebody's medical record.
CREATE OR REPLACE FUNCTION public.patient_reading_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid;
BEGIN
  SELECT id INTO me FROM users WHERE auth_id = auth.uid();
  -- Service-role writes (an API route acting for a clinician) have no auth.uid()
  -- and keep whatever they set deliberately.
  IF me IS NULL THEN RETURN NEW; END IF;

  NEW.recorded_by := me;
  NEW.source := CASE WHEN NEW.patient_id = me THEN 'patient'
                     WHEN NEW.patient_id IN (SELECT my_caregiver_client_ids()) THEN 'caregiver'
                     ELSE 'patient' END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_patient_reading_stamp ON public.patient_readings;
CREATE TRIGGER trg_patient_reading_stamp
  BEFORE INSERT ON public.patient_readings
  FOR EACH ROW EXECUTE FUNCTION public.patient_reading_stamp();

-- ── care_plan_task_logs: the caregiver's tick ────────────────────────────────
-- The existing policies cover the patient and their caretaker. A caregiver with
-- monitor_record standing gets the same ability, bounded the same way: an
-- active plan, its own task, and today or yesterday.

DROP POLICY IF EXISTS "caregiver ticks client care plan task" ON public.care_plan_task_logs;
CREATE POLICY "caregiver ticks client care plan task" ON public.care_plan_task_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    plan_id IN (SELECT id FROM public.care_plans
                 WHERE status = 'active'
                   AND patient_id IN (SELECT public.my_caregiver_recordable_ids())
                   AND care_plan_task_logs.done_on >= starts_on
                   AND (ends_on IS NULL OR care_plan_task_logs.done_on <= ends_on))
    AND task_id IN (SELECT id FROM public.care_plan_tasks t WHERE t.plan_id = care_plan_task_logs.plan_id)
    AND done_on BETWEEN current_date - 1 AND current_date
  );

DROP POLICY IF EXISTS "caregiver unticks client care plan task" ON public.care_plan_task_logs;
CREATE POLICY "caregiver unticks client care plan task" ON public.care_plan_task_logs
  FOR DELETE TO authenticated
  USING (plan_id IN (SELECT id FROM public.care_plans
                      WHERE patient_id IN (SELECT public.my_caregiver_recordable_ids()))
         AND done_on >= current_date - 1);

-- A caregiver, and a recipient of a 'full' share, can read the plan and its
-- ticks. 'adherence' and 'adherence_readings' deliberately cannot: a task
-- titled "Metformin 500mg, morning" names the diagnosis.
DROP POLICY IF EXISTS "care plans readable by caregiver" ON public.care_plans;
CREATE POLICY "care plans readable by caregiver" ON public.care_plans
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.my_caregiver_client_ids())
         OR patient_id IN (SELECT public.shared_with_me('full')));

-- Tasks and logs already have "readable with their plan" policies that defer to
-- care_plans' own RLS, so the policy above reaches them without a second one.

-- ── appointment_responses ────────────────────────────────────────────────────

DROP POLICY IF EXISTS "appointment responses readable by patient" ON public.appointment_responses;
CREATE POLICY "appointment responses readable by patient" ON public.appointment_responses
  FOR SELECT TO authenticated
  USING (appointment_id IN (SELECT id FROM public.appointments));  -- appointments' own RLS applies

DROP POLICY IF EXISTS "patient answers own appointment" ON public.appointment_responses;
CREATE POLICY "patient answers own appointment" ON public.appointment_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    appointment_id IN (
      SELECT id FROM public.appointments
       WHERE patient_id IN (SELECT public.current_patient_ids())
         AND appointment_date >= current_date
         AND status NOT IN ('cancelled', 'completed', 'no_show')
    )
  );

-- Stamp the responder from the session. Without this the column is a free-text
-- claim about who answered.
CREATE OR REPLACE FUNCTION public.appointment_response_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.responded_by := (SELECT id FROM users WHERE auth_id = auth.uid());
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_appointment_response_stamp ON public.appointment_responses;
CREATE TRIGGER trg_appointment_response_stamp
  BEFORE INSERT ON public.appointment_responses
  FOR EACH ROW EXECUTE FUNCTION public.appointment_response_stamp();

-- appointment_reminders is a delivery ledger, not patient-facing. No client
-- policy at all: RLS is on and nothing is granted, so only the service-role
-- sweep can see or write it.

-- ── care_progress_shares ─────────────────────────────────────────────────────
-- Both sides read it: the patient needs their list of who can see them, the
-- recipient needs their list of invitations.

DROP POLICY IF EXISTS "shares readable by both sides" ON public.care_progress_shares;
CREATE POLICY "shares readable by both sides" ON public.care_progress_shares
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.current_patient_ids())
         OR recipient_id = (SELECT id FROM public.users WHERE auth_id = auth.uid()));

DROP POLICY IF EXISTS "share events readable by both sides" ON public.care_progress_share_events;
CREATE POLICY "share events readable by both sides" ON public.care_progress_share_events
  FOR SELECT TO authenticated
  USING (patient_id IN (SELECT public.current_patient_ids())
         OR recipient_id = (SELECT id FROM public.users WHERE auth_id = auth.uid()));

-- No INSERT or UPDATE policy. Every write goes through /api/care-shares, which
-- resolves the recipient from their patient_code, rate-limits the lookup so the
-- endpoint cannot be used to enumerate accounts, and refuses to let a recipient
-- widen their own scope. Same trust model as dependent linking, for the same
-- reason: the rules are not expressible as a row predicate.

-- ── caregivers / caregiver_assignments ───────────────────────────────────────

DROP POLICY IF EXISTS "caregiver reads own record" ON public.caregivers;
CREATE POLICY "caregiver reads own record" ON public.caregivers
  FOR SELECT TO authenticated
  USING (user_id = (SELECT id FROM public.users WHERE auth_id = auth.uid()));

-- A client needs to see who their caregiver is -- name, qualification, whether
-- anybody verified them -- or the assignment is a row they cannot evaluate.
DROP POLICY IF EXISTS "client reads their caregiver" ON public.caregivers;
CREATE POLICY "client reads their caregiver" ON public.caregivers
  FOR SELECT TO authenticated
  USING (id IN (SELECT caregiver_id FROM public.caregiver_assignments
                 WHERE client_id IN (SELECT public.current_patient_ids())
                   AND status IN ('pending', 'active')));

DROP POLICY IF EXISTS "assignments readable by both sides" ON public.caregiver_assignments;
CREATE POLICY "assignments readable by both sides" ON public.caregiver_assignments
  FOR SELECT TO authenticated
  USING (client_id IN (SELECT public.current_patient_ids())
         OR caregiver_id IN (SELECT c.id FROM public.caregivers c
                              JOIN public.users u ON u.id = c.user_id
                             WHERE u.auth_id = auth.uid()));

-- Writes go through /api/caregiver/*, for the same reason the shares do: the
-- invitation resolves a code to an account, must be rate-limited, and the
-- acceptance has to be checked against which side was invited.

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Grants
-- ─────────────────────────────────────────────────────────────────────────────

GRANT SELECT, INSERT, UPDATE, DELETE ON public.patient_readings TO authenticated;
GRANT SELECT, INSERT                 ON public.appointment_responses TO authenticated;
GRANT SELECT                         ON public.care_progress_shares TO authenticated;
GRANT SELECT                         ON public.care_progress_share_events TO authenticated;
GRANT SELECT                         ON public.caregivers TO authenticated;
GRANT SELECT                         ON public.caregiver_assignments TO authenticated;
-- appointment_reminders: no grant. Service role only, by omission.

-- Realtime, so a caregiver watching a client sees a tick or a reading land
-- rather than finding out on next pull-to-refresh. care_plan_task_logs is
-- already in the publication (20261013000006).
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.patient_readings;
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.appointment_responses;
EXCEPTION WHEN others THEN NULL; END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Adherence without the plan
-- ─────────────────────────────────────────────────────────────────────────────
--
-- The narrowest share -- 'adherence', which is the default and the one meant
-- for a peer in a support group -- promises a consistency figure and no detail.
-- But a consistency figure is DERIVED from the plan: how many occurrences were
-- asked for on each day, and how many were logged. The policies above correctly
-- refuse that viewer the care_plans rows, which left the narrowest scope able to
-- show nothing at all.
--
-- Rather than widen the policy, these two functions hand back the schedule with
-- the titles removed. A task becomes a cadence, a count, a window and an id --
-- enough to compute the chart, and nothing that names a drug or a diagnosis.
-- "Metformin 500mg, morning" becomes ('daily', 1, no end date).
--
-- The arithmetic deliberately stays in TypeScript (lib/carePlanAdherence), used
-- by every surface. Reimplementing the day-by-day rules in SQL for this one
-- caller would be a second definition of adherence, and the two would drift --
-- which is the exact fault lib/carePlanProgress was extracted to end.

/** True when the caller may see p_patient_id's adherence at all. */
CREATE OR REPLACE FUNCTION public.may_see_adherence(p_patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_patient_id IN (SELECT current_patient_ids())
      OR p_patient_id IN (SELECT my_caregiver_client_ids())
      OR p_patient_id IN (SELECT shared_with_me('adherence'));
$$;

REVOKE ALL ON FUNCTION public.may_see_adherence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.may_see_adherence(uuid) TO authenticated;

/**
 * The shape of somebody's schedule, with no titles and no conditions.
 *
 * Returns one row per live task of every active plan, plus the plan's start
 * date, which the day-by-day rules need in order not to count a day before the
 * plan existed as a miss.
 */
CREATE OR REPLACE FUNCTION public.shared_care_schedule(p_patient_id uuid)
RETURNS TABLE (
  task_id          uuid,
  plan_id          uuid,
  plan_starts_on   date,
  cadence          text,
  times_per_period smallint,
  due_on           date,
  ends_on          date,
  -- Whether the task asks for a reading. The KIND is disclosed, never the
  -- title: "a blood pressure task" is a far weaker signal than
  -- "Amlodipine 10mg", and the chart needs it to label the series.
  measure          text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id, p.id, p.starts_on, t.cadence, t.times_per_period, t.due_on,
         COALESCE(t.ends_on, p.ends_on), t.measure
    FROM care_plans p
    JOIN care_plan_tasks t ON t.plan_id = p.id
   WHERE p.patient_id = p_patient_id
     AND p.status = 'active'
     AND public.may_see_adherence(p_patient_id)
   ORDER BY p.created_at DESC, t.sort_order;
$$;

REVOKE ALL ON FUNCTION public.shared_care_schedule(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_care_schedule(uuid) TO authenticated;

/** The chosen days and times for those tasks, which say which day each falls on. */
CREATE OR REPLACE FUNCTION public.shared_care_times(p_patient_id uuid)
RETURNS TABLE (
  task_id      uuid,
  slot         smallint,
  enabled      boolean,
  day_of_week  smallint,
  day_of_month smallint,
  time_of_day  time
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ti.task_id, ti.slot, ti.enabled, ti.day_of_week, ti.day_of_month, ti.time_of_day
    FROM care_plan_task_times ti
    JOIN care_plan_tasks t ON t.id = ti.task_id
    JOIN care_plans p ON p.id = t.plan_id
   WHERE p.patient_id = p_patient_id
     AND p.status = 'active'
     AND public.may_see_adherence(p_patient_id)
   ORDER BY ti.task_id, ti.slot;
$$;

REVOKE ALL ON FUNCTION public.shared_care_times(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_care_times(uuid) TO authenticated;

/** The ticks, as (task, day, slot) and nothing else. */
CREATE OR REPLACE FUNCTION public.shared_care_logs(p_patient_id uuid, p_since date)
RETURNS TABLE (task_id uuid, done_on date, slot smallint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.task_id, l.done_on, l.slot
    FROM care_plan_task_logs l
    JOIN care_plans p ON p.id = l.plan_id
   WHERE p.patient_id = p_patient_id
     AND l.done_on >= p_since
     AND public.may_see_adherence(p_patient_id);
$$;

REVOKE ALL ON FUNCTION public.shared_care_logs(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_care_logs(uuid, date) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. The clinician who asked for the reading
-- ─────────────────────────────────────────────────────────────────────────────
--
-- A gap in section 7, found while wiring the doctor app: hospital staff can
-- already read care_plans and care_plan_task_logs for their own hospital, but
-- nothing above gave them patient_readings. So a doctor could prescribe "check
-- your blood pressure every morning", watch the ticks arrive, and never see a
-- single number -- which is most of the clinical value of the feature.
--
-- Scoped to the clinical relationship rather than to the hospital at large. A
-- hospital with four hundred staff must not have four hundred people able to
-- read the home blood sugars of everyone who ever booked there. The two things
-- that justify the read are:
--
--   the patient has an active care plan at that hospital -- somebody there is
--   managing this, and the readings are what they are managing by;
--
--   or the caller is the doctor on a live appointment with them -- the person in
--   the room, who needs the trend during the consultation.

DROP POLICY IF EXISTS "readings readable by treating hospital" ON public.patient_readings;
CREATE POLICY "readings readable by treating hospital" ON public.patient_readings
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.care_plans p
       WHERE p.patient_id = patient_readings.patient_id
         AND p.status = 'active'
         AND p.hospital_id IN (SELECT public.my_staff_hospital_ids())
    )
    OR EXISTS (
      SELECT 1 FROM public.appointments a
       WHERE a.patient_id = patient_readings.patient_id
         AND a.doctor_id IN (SELECT public.current_doctor_ids())
         AND a.status NOT IN ('cancelled', 'completed', 'no_show')
    )
  );

-- Likewise for the adherence RPCs, so the doctor app can draw the same chart
-- the patient sees rather than a second, differently-computed one.
CREATE OR REPLACE FUNCTION public.may_see_adherence(p_patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_patient_id IN (SELECT current_patient_ids())
      OR p_patient_id IN (SELECT my_caregiver_client_ids())
      OR p_patient_id IN (SELECT shared_with_me('adherence'))
      OR EXISTS (
           SELECT 1 FROM care_plans p
            WHERE p.patient_id = p_patient_id
              AND p.status = 'active'
              AND p.hospital_id IN (SELECT my_staff_hospital_ids())
         )
      OR EXISTS (
           SELECT 1 FROM appointments a
            WHERE a.patient_id = p_patient_id
              AND a.doctor_id IN (SELECT current_doctor_ids())
              AND a.status NOT IN ('cancelled', 'completed', 'no_show')
         );
$$;

REVOKE ALL ON FUNCTION public.may_see_adherence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.may_see_adherence(uuid) TO authenticated;
