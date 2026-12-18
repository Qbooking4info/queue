-- Virtual consultations hold a queue slot; physical visits do not.
--
-- The rule this encodes, from how Nigerian outpatient clinics actually run:
-- a physical patient joins the queue by arriving, and nothing they do from
-- home can take a number. A virtual patient has nowhere to arrive, so their
-- booked time IS their arrival -- they hold a slot from the moment the
-- booking is confirmed, ranked at the time they booked.
--
-- The consequence is the ordering a desk would produce by hand. A virtual
-- consult booked for 12:00 sits at 12:00 in the queue: everyone who walks in
-- before 12:00 is ahead of them, everyone who walks in after is behind. No
-- special-casing, no separate virtual queue -- one ordering key, chosen per
-- row by visit type.
--
-- Two changes, both to existing functions, both additive in behaviour:
--   1. renumber_queue_after_change() no longer gives up on a row with no
--      check_in_date when that row is a virtual booking. It has an
--      appointment_date instead, and that is the day its queue belongs to.
--   2. renumber_doctor_queue() admits confirmed virtual bookings for the day
--      into the ranking, and ranks every row by its own arrival notion.
--
-- Everything else in renumber_doctor_queue -- the advisory lock, the medians,
-- the weekday/hour conditioning, the estimate formula -- is carried over
-- unchanged from 20261031000001.

-- ---------------------------------------------------------------------------
-- 1. A virtual booking's queue day is its appointment date
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION renumber_queue_after_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  -- check_in_date is stamped at check-in, so a virtual booking that was never
  -- physically checked in has none. Falling back to appointment_date for those
  -- is what lets a confirmed virtual row be ranked at all.
  v_date date := COALESCE(
    NEW.check_in_date,
    OLD.check_in_date,
    CASE WHEN COALESCE(NEW.type, OLD.type) = 'virtual'
         THEN COALESCE(NEW.appointment_date, OLD.appointment_date)
    END
  );
BEGIN
  IF v_date IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.doctor_id IS NOT NULL THEN
    PERFORM renumber_doctor_queue(NEW.hospital_id, NEW.doctor_id, v_date);
  END IF;
  IF NEW.assigned_doctor_id IS NOT NULL AND NEW.assigned_doctor_id IS DISTINCT FROM NEW.doctor_id THEN
    PERFORM renumber_doctor_queue(NEW.hospital_id, NEW.assigned_doctor_id, v_date);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.doctor_id IS NOT NULL
       AND OLD.doctor_id IS DISTINCT FROM NEW.doctor_id
       AND OLD.doctor_id IS DISTINCT FROM NEW.assigned_doctor_id THEN
      PERFORM renumber_doctor_queue(OLD.hospital_id, OLD.doctor_id, COALESCE(OLD.check_in_date, v_date));
    END IF;
    IF OLD.assigned_doctor_id IS NOT NULL
       AND OLD.assigned_doctor_id IS DISTINCT FROM NEW.doctor_id
       AND OLD.assigned_doctor_id IS DISTINCT FROM NEW.assigned_doctor_id THEN
      PERFORM renumber_doctor_queue(OLD.hospital_id, OLD.assigned_doctor_id, COALESCE(OLD.check_in_date, v_date));
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- appointment_date joins the watch list: a virtual booking moved to another
-- day has to leave the old day's queue and join the new one. type joins it so
-- a booking converted between virtual and in-person is re-ranked under the
-- other rule rather than keeping a position it is no longer entitled to.
DROP TRIGGER IF EXISTS renumber_queue_after_change ON appointments;
CREATE TRIGGER renumber_queue_after_change
  AFTER INSERT OR UPDATE OF status, doctor_id, assigned_doctor_id, urgency, checked_in_at,
                            queue_rank_override, requeued_at, appointment_date, start_time, type
                            ON appointments
  FOR EACH ROW EXECUTE FUNCTION renumber_queue_after_change();

-- ---------------------------------------------------------------------------
-- 2. One ordering key, chosen per row by visit type
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION renumber_doctor_queue(p_hospital_id uuid, p_doctor_id uuid, p_check_in_date date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_consult_secs numeric;
  v_wait_secs    numeric;
  v_clinic_id    uuid;
  v_dow          int;
  v_hour         int;
  v_cond_secs    numeric;
  v_cond_n       bigint;
BEGIN
  IF p_doctor_id IS NULL OR p_check_in_date IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_doctor_id::text || ':' || p_check_in_date::text, 0));

  SELECT clinic_id INTO v_clinic_id FROM doctors WHERE id = p_doctor_id;

  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY consult_duration_secs) INTO v_consult_secs
  FROM appointments
  WHERE doctor_id = p_doctor_id
    AND consult_duration_secs IS NOT NULL
    AND consult_ended_at IS NOT NULL;

  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY waiting_time_secs) INTO v_wait_secs
  FROM appointments
  WHERE hospital_id = p_hospital_id AND waiting_time_secs IS NOT NULL
    AND (v_clinic_id IS NULL OR clinic_id = v_clinic_id);

  v_dow  := extract(isodow FROM (now() AT TIME ZONE 'Africa/Lagos'));
  v_hour := extract(hour   FROM (now() AT TIME ZONE 'Africa/Lagos'));

  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY waiting_time_secs), count(*)
    INTO v_cond_secs, v_cond_n
  FROM appointments
  WHERE hospital_id = p_hospital_id AND waiting_time_secs IS NOT NULL
    AND (v_clinic_id IS NULL OR clinic_id = v_clinic_id)
    AND extract(isodow FROM (checked_in_at AT TIME ZONE 'Africa/Lagos')) = v_dow
    AND abs(extract(hour FROM (checked_in_at AT TIME ZONE 'Africa/Lagos')) - v_hour) <= 1;

  IF v_cond_n >= 20 AND v_cond_secs IS NOT NULL THEN
    v_wait_secs := v_cond_secs;
  END IF;

  WITH ranked AS (
    SELECT a.id,
      row_number() OVER (
        ORDER BY (a.urgency = 'emergency') DESC,
                 COALESCE(
                   a.queue_rank_override,
                   extract(epoch from COALESCE(
                     -- A return from the lab still wins, for either visit type.
                     a.requeued_at,
                     CASE
                       -- A virtual patient's booked time is their arrival. This
                       -- is the whole rule: it places them among the walk-ins
                       -- by when they were due, not by when they were booked
                       -- and not ahead of everyone already in the room.
                       WHEN a.type = 'virtual'
                         THEN (a.appointment_date + a.start_time) AT TIME ZONE 'Africa/Lagos'
                       ELSE a.checked_in_at
                     END
                   ))
                 ) ASC NULLS LAST,
                 a.created_at ASC, a.id
      ) AS rn
    FROM appointments a
    WHERE a.hospital_id = p_hospital_id
      AND (a.doctor_id = p_doctor_id OR a.assigned_doctor_id = p_doctor_id)
      AND (
        -- Physically present, however they got here.
        (a.status IN ('checked_in', 'in_progress') AND a.check_in_date = p_check_in_date)
        -- Or waiting at home for a call that is booked for today. Only
        -- 'confirmed' qualifies: a virtual booking still pending approval has
        -- not been promised a slot, and must not hold one.
        OR (a.type = 'virtual' AND a.status = 'confirmed' AND a.appointment_date = p_check_in_date)
      )
  ), est AS (
    SELECT id, rn,
      CASE WHEN v_consult_secs IS NULL AND v_wait_secs IS NULL THEN NULL
           ELSE round(greatest(COALESCE(v_wait_secs, 0), (rn - 1) * COALESCE(v_consult_secs, 0)) / 60)
      END AS wait_min
    FROM ranked
  )
  UPDATE appointments a
  SET queue_position = est.rn,
      estimated_wait = est.wait_min
  FROM est
  WHERE a.id = est.id
    AND (a.queue_position IS DISTINCT FROM est.rn OR a.estimated_wait IS DISTINCT FROM est.wait_min);
END;
$$;

-- Verify:
--   -- a virtual booking confirmed for today is ranked without ever checking in
--   select type, status, queue_position, start_time
--   from appointments
--   where doctor_id = :doc and (check_in_date = current_date or appointment_date = current_date)
--   order by queue_position;
--
--   -- the trigger watches the new columns
--   select array_agg(a.attname order by a.attname)
--   from pg_trigger t
--   join unnest(t.tgattr) col(attnum) on true
--   join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = col.attnum
--   where t.tgname = 'renumber_queue_after_change';
