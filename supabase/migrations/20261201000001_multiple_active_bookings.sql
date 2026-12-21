-- ── A patient may hold several live bookings, capped ────────────────────────
--
-- 20260801000001 allowed exactly ONE live non-emergency booking per patient per
-- hospital (per clinic at a multi-clinic hospital), for any date. That is far
-- too tight. A patient legitimately has a course of treatment at one clinic and
-- an unrelated appointment at another, and the rule blocked three real things:
--
--   * A series. "Come back in three weeks" could not be booked while this
--     week's visit was still open.
--   * The doctor's own follow-up button. /api/appointments/[id]/follow-up
--     inserts the next visit while the source appointment is still
--     `in_progress`, so the trigger rejected the insert and the doctor got a
--     raw Postgres exception at the end of a consult.
--   * A second department, or a second hospital entirely.
--
-- What the rule was actually protecting against is narrower than what it did:
-- a double-tap or a retry-after-a-dropped-confirm creating two rows for the
-- same visit, and one patient quietly accumulating bookings they will not keep.
-- Those are two different problems and they now get two different guards.
--
--   1. DUPLICATE. The same hospital, the same clinic, the same date is a
--      duplicate and is refused. Different date, different clinic or different
--      hospital is a different appointment and goes through.
--   2. VOLUME. At most 5 live bookings per patient at any one time, across
--      every hospital. A cap rather than a ban: five is more than anybody
--      genuinely managing their care needs open at once, and well clear of the
--      three or four a patient with a chronic condition and a referral really
--      does hold.
--
-- Emergency bookings are exempt from both -- a patient in crisis is not turned
-- away for having a full diary -- and keep the narrow three-minute resubmit
-- guard from 20260923000001. Unregistered walk-ins (patient_id null) are exempt
-- from both too: there is nothing to attribute them to.

CREATE OR REPLACE FUNCTION check_duplicate_active_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conflict_ref text;
  v_live_count   integer;
  v_cap          integer := 5;
BEGIN
  IF COALESCE(NEW.urgency, 'routine') = 'emergency' THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- ── 1. The same appointment booked twice ─────────────────────────────────
  -- Hospital AND clinic AND date must all match to count as a duplicate. Note
  -- `IS NOT DISTINCT FROM` on clinic_id: plain `=` is NULL on a row with no
  -- clinic, so two clinic-less bookings at the same hospital on the same day
  -- would never have matched each other.
  --
  -- Reschedules insert the new row before cancelling the old one (see
  -- rescheduleAppointment), so the row being replaced is excluded by
  -- rescheduled_from rather than by requiring cancel-then-insert ordering.
  SELECT booking_ref INTO v_conflict_ref
  FROM appointments
  WHERE patient_id IS NOT DISTINCT FROM NEW.patient_id
    AND hospital_id IS NOT DISTINCT FROM NEW.hospital_id
    AND clinic_id IS NOT DISTINCT FROM NEW.clinic_id
    AND appointment_date = NEW.appointment_date
    AND status NOT IN ('completed', 'cancelled', 'no_show')
    AND COALESCE(urgency, 'routine') <> 'emergency'
    AND id IS DISTINCT FROM NEW.rescheduled_from
    AND CASE WHEN NEW.dependent_id IS NOT NULL
             THEN dependent_id = NEW.dependent_id
             ELSE dependent_id IS NULL
        END
  LIMIT 1;

  IF v_conflict_ref IS NOT NULL THEN
    RAISE EXCEPTION
      'Already booked (%) here on %. Pick another day, or cancel that one first.',
      v_conflict_ref, NEW.appointment_date;
  END IF;

  -- ── 2. Too many open at once ─────────────────────────────────────────────
  -- Counted across every hospital, since the point is how much this patient is
  -- holding in total. Past dates are excluded: an appointment that has simply
  -- gone by without being closed out is a housekeeping failure
  -- (process_missed_appointments sweeps it to no_show) and must not consume the
  -- allowance of somebody trying to book today.
  SELECT count(*) INTO v_live_count
  FROM appointments
  WHERE patient_id IS NOT DISTINCT FROM NEW.patient_id
    AND status NOT IN ('completed', 'cancelled', 'no_show')
    AND COALESCE(urgency, 'routine') <> 'emergency'
    AND appointment_date >= CURRENT_DATE
    AND id IS DISTINCT FROM NEW.rescheduled_from
    AND CASE WHEN NEW.dependent_id IS NOT NULL
             THEN dependent_id = NEW.dependent_id
             ELSE dependent_id IS NULL
        END;

  IF v_live_count >= v_cap THEN
    RAISE EXCEPTION
      'That would be % upcoming appointments at once, which is the limit. Keep or cancel one of the existing bookings first.',
      v_cap + 1;
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger definition is unchanged; re-asserted so applying this file alone on a
-- database that somehow lost it is still correct.
DROP TRIGGER IF EXISTS enforce_no_duplicate_active_booking ON appointments;
CREATE TRIGGER enforce_no_duplicate_active_booking
  BEFORE INSERT ON appointments
  FOR EACH ROW EXECUTE FUNCTION check_duplicate_active_booking();

-- The volume count scans by patient and date on every insert.
CREATE INDEX IF NOT EXISTS appointments_patient_live_upcoming
  ON appointments (patient_id, appointment_date)
  WHERE status NOT IN ('completed', 'cancelled', 'no_show');
