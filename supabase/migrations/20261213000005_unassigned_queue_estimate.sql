-- A queue estimate before a doctor is assigned.
--
-- Position and estimated wait came from renumber_doctor_queue, which runs per
-- doctor. A patient checked in at an OPD with no doctor yet -- which is the
-- normal state at a Nigerian clinic, where "a doctor will be assigned when you
-- arrive" is the model -- therefore had queue_position and estimated_wait both
-- NULL, and the app showed them nothing at all. They are standing in the room
-- with no idea whether they are third or thirtieth.
--
-- They cannot be given one number, because which doctor they land with decides
-- it. They can be given the range. With three doctors holding 10, 15 and 20
-- patients, a patient joining now will be somewhere between 11th and 21st, and
-- the wait is the average of what each of those three queues implies.
--
-- Called only by web/src/app/api/appointments/[id]/queue-position (service
-- role). Deliberately not granted to authenticated: it aggregates every
-- doctor's live load at a hospital, and a patient should learn their own
-- estimate through their own appointment, not query any hospital's board.

CREATE OR REPLACE FUNCTION estimate_unassigned_queue(
  p_hospital_id   uuid,
  p_check_in_date date,
  p_clinic_id     uuid DEFAULT NULL
)
RETURNS TABLE (
  doctors_considered int,
  min_position       int,
  max_position       int,
  estimated_wait_min int
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- Hospital-wide median consult time, used for a doctor with no finished
  -- consultations of their own yet (a locum, or someone newly added). Without
  -- it a single new doctor would drag the averaged wait to zero and the
  -- estimate would read as "no wait" in a full waiting room.
  v_fallback_secs numeric;
BEGIN
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY a.consult_duration_secs)
    INTO v_fallback_secs
    FROM appointments a
    JOIN doctors d ON d.id = a.doctor_id
   WHERE d.hospital_id = p_hospital_id
     AND a.consult_duration_secs IS NOT NULL
     AND a.consult_ended_at IS NOT NULL
     AND (p_clinic_id IS NULL OR d.clinic_id = p_clinic_id);

  RETURN QUERY
  WITH live_load AS (
    -- Everyone currently in, or holding, a queue today, per doctor. The two
    -- arms match renumber_doctor_queue exactly: physically present, or a
    -- confirmed virtual booking for today (20261213000001).
    SELECT COALESCE(a.doctor_id, a.assigned_doctor_id) AS doctor_id, count(*) AS waiting
      FROM appointments a
     WHERE a.hospital_id = p_hospital_id
       AND COALESCE(a.doctor_id, a.assigned_doctor_id) IS NOT NULL
       AND (
         (a.status IN ('checked_in', 'in_progress') AND a.check_in_date = p_check_in_date)
         OR (a.type = 'virtual' AND a.status = 'confirmed' AND a.appointment_date = p_check_in_date)
       )
     GROUP BY 1
  ), consulting AS (
    -- Who this patient could actually be handed to. On duty counts even with an
    -- empty queue -- that doctor is exactly who makes the best case of the
    -- range true -- and a doctor already holding patients counts even if they
    -- forgot to flip their status, because the patients are real either way.
    SELECT d.id,
           COALESCE(l.waiting, 0) AS waiting,
           (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY a2.consult_duration_secs)
              FROM appointments a2
             WHERE a2.doctor_id = d.id
               AND a2.consult_duration_secs IS NOT NULL
               AND a2.consult_ended_at IS NOT NULL) AS consult_secs
      FROM doctors d
      LEFT JOIN live_load l ON l.doctor_id = d.id
     WHERE d.hospital_id = p_hospital_id
       AND d.is_active
       AND (p_clinic_id IS NULL OR d.clinic_id = p_clinic_id)
       AND (COALESCE(d.availability_status, 'off_duty') = 'on_duty' OR l.waiting IS NOT NULL)
  )
  SELECT count(*)::int,
         (min(c.waiting) + 1)::int,
         (max(c.waiting) + 1)::int,
         CASE
           WHEN count(*) = 0 THEN NULL
           -- Nothing anywhere to estimate from: say nothing rather than guess.
           WHEN v_fallback_secs IS NULL
                AND count(*) FILTER (WHERE c.consult_secs IS NOT NULL) = 0 THEN NULL
           ELSE round(
             avg(c.waiting * COALESCE(c.consult_secs, v_fallback_secs, 0)) / 60
           )::int
         END
    FROM consulting c;
END;
$$;

COMMENT ON FUNCTION estimate_unassigned_queue(uuid, date, uuid) IS
  'Position range and averaged wait for a checked-in patient with no doctor assigned yet. min/max are (fewest patients on any available doctor + 1) and (most + 1); the wait is the mean across those doctors of their own queue length times their own median consult time.';

REVOKE ALL ON FUNCTION estimate_unassigned_queue(uuid, date, uuid) FROM public, anon, authenticated;

-- Verification (read-only; run after applying)
--   select * from estimate_unassigned_queue(
--     (select id from hospitals limit 1), current_date, null);
--   -- doctors_considered 0 => min/max null, which the route reports as "no estimate yet"
