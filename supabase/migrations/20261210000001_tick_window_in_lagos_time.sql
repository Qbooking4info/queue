-- Ticking a care-plan task fails for the first hour of every Nigerian day.
--
-- The database runs in UTC. Nigeria is WAT, UTC+1, with no daylight saving. So
-- between 00:00 and 01:00 WAT the patient's phone has already rolled over to
-- the new day while the database's `current_date` is still on the old one.
--
-- `keepOccurrence` sends `done_on` as the DEVICE's local date -- correctly, as
-- that is the day the dose belongs to -- and both INSERT policies then checked
-- it with `done_on BETWEEN current_date - 1 AND current_date`, a UTC window.
-- At 00:12 WAT on 10 December the app sends '2026-12-10' and the window is
-- ['2026-12-08', '2026-12-09'], so the row is refused and the patient is shown
--
--     new row violates row-level security policy for table "care_plan_task_logs"
--
-- Measured on production at 2026-12-09 23:12 UTC: current_date 2026-12-09,
-- (now() at time zone 'Africa/Lagos')::date 2026-12-10.
--
-- One hour in twenty-four, every day, and the worst hour to lose: somebody
-- ticking off a bedtime dose just after midnight is precisely the patient this
-- feature is for. It is also invisible in any daytime testing, which is why it
-- has been shipped and broken.
--
-- The fix is to compare a patient-local date against a patient-local date. The
-- lower bounds are left alone: a device date can run at most a day AHEAD of
-- UTC, never behind, so `>= current_date - 1` was never the failing half, and
-- widening it would let older rows be written.
--
-- Nothing is widened and nothing new is allowed: the window is still exactly
-- "today or yesterday", counted where the patient lives.

-- ── the shared definition of "today" ─────────────────────────────────────────
--
-- One function rather than the expression inlined in four places, so the two
-- tick policies and anything added later cannot drift apart on what a day is.
--
-- Africa/Lagos, hardcoded, is right rather than lazy: Queue is a Nigerian
-- platform, the whole country is UTC+1, and WAT has no daylight saving, so this
-- is a fixed offset that will not shift under us. A patient who travels far
-- enough east can still be a day ahead of Lagos; the window's existing day of
-- slack absorbs most of that, and a wrong-day tick is a better failure than a
-- refused one.
--
-- STABLE, not IMMUTABLE: it reads the clock. Not SECURITY DEFINER either -- it
-- touches no table, so there is no privilege to borrow and nothing to revoke
-- beyond the default.
CREATE OR REPLACE FUNCTION public.queue_today()
RETURNS date
LANGUAGE sql
STABLE
SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'Africa/Lagos')::date $$;

COMMENT ON FUNCTION public.queue_today() IS
  'Today''s date in Nigeria (WAT, UTC+1). The database is UTC, so current_date '
  'is the wrong answer for the first hour of every Nigerian day. Use this '
  'wherever a date sent by a device is compared against "today".';

REVOKE ALL ON FUNCTION public.queue_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_today() TO authenticated, service_role;

-- ── the patient's tick ───────────────────────────────────────────────────────
-- Recreated verbatim from 20261013000006 except for the final line.
DROP POLICY IF EXISTS "patient ticks own care plan task" ON public.care_plan_task_logs;
CREATE POLICY "patient ticks own care plan task" ON public.care_plan_task_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    plan_id IN (SELECT id FROM public.care_plans
                 WHERE status = 'active'
                   AND patient_id IN (SELECT public.current_patient_ids())
                   AND care_plan_task_logs.done_on >= starts_on
                   AND (ends_on IS NULL OR care_plan_task_logs.done_on <= ends_on))
    AND task_id IN (SELECT id FROM public.care_plan_tasks t WHERE t.plan_id = care_plan_task_logs.plan_id)
    AND done_on BETWEEN public.queue_today() - 1 AND public.queue_today()
  );

-- ── the caregiver's tick ─────────────────────────────────────────────────────
-- The same bug, from 20261129000001, and it has to move with the patient's or a
-- caregiver recording a client's midnight dose hits exactly what the patient
-- hit. Recreated verbatim except for the final line.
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
    AND done_on BETWEEN public.queue_today() - 1 AND public.queue_today()
  );

-- The two DELETE policies are deliberately untouched. Both read
-- `done_on >= current_date - 1`, a lower bound only, and a device date that
-- runs ahead of UTC satisfies a lower bound more easily, not less. Changing
-- them would alter who can untick what, which is not this migration's business.
