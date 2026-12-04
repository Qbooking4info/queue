/**
 * What the care-plan schema in front of us actually supports.
 *
 * Why this exists: `20261129000001` adds `care_plan_tasks.measure` (a task that
 * asks for a number rather than a tick) and the `patient_readings` table. The
 * app was written against that migration before it was applied, and PostgREST
 * rejects the WHOLE select when one embedded column is unknown -- so
 * `CarePlansScreen`, which asked for `measure`, got an error and rendered an
 * empty list. Every plan the patient had was invisible.
 *
 * The giveaway was that the home screen still showed one: `carePlanSummary.ts`
 * happens not to select `measure`, so its query succeeded. Two queries for the
 * same data, one of which worked, which is exactly the shape of a column
 * problem rather than an RLS or a data problem.
 *
 * The app must not be broken by a migration that has not been applied yet, so
 * each capability is probed once per session and the queries adapt. When the
 * migration lands, nothing here needs changing -- the probes simply start
 * returning true.
 *
 * One probe per capability per app launch: a `select(col).limit(1)` is a cheap
 * index-free lookup, and the result is cached for the life of the process.
 */
import { supabase } from './supabase'

/** Columns of `care_plan_tasks` that exist regardless of the migration. */
const TASK_BASE = 'id, title, cadence, due_on, times_per_period, ends_on, sort_order'

let measureProbe: Promise<boolean> | null = null
let readingsProbe: Promise<boolean> | null = null

/** Does `care_plan_tasks.measure` exist? */
export function supportsMeasure(): Promise<boolean> {
  if (!measureProbe) {
    measureProbe = (async () => {
      try {
        const { error } = await supabase.from('care_plan_tasks').select('measure').limit(1)
        return !error
      } catch {
        // A network failure is not evidence either way. Assume the narrower
        // shape, which always works, rather than caching a false positive that
        // would blank the screen for the rest of the session.
        return false
      }
    })()
  }
  return measureProbe
}

/** Does the `patient_readings` table exist? */
export function supportsReadings(): Promise<boolean> {
  if (!readingsProbe) {
    readingsProbe = (async () => {
      try {
        const { error } = await supabase.from('patient_readings').select('id').limit(1)
        return !error
      } catch {
        // A network failure is not evidence either way. Assume the narrower
        // shape, which always works, rather than caching a false positive that
        // would blank the screen for the rest of the session.
        return false
      }
    })()
  }
  return readingsProbe
}

/**
 * The `care_plan_tasks(...)` column list to embed, with `measure` only when it
 * is really there. Callers treat a missing `measure` as null, which is what a
 * task that asks for no number means anyway.
 */
export async function carePlanTaskColumns(extra?: string): Promise<string> {
  const cols = (await supportsMeasure()) ? `${TASK_BASE}, measure` : TASK_BASE
  return extra ? `${cols}, ${extra}` : cols
}

let intentProbe: Promise<boolean> | null = null

/**
 * Does `appointments.attendance_intent` exist?
 *
 * Same migration, same failure mode, different screen: `appointmentPrompts`
 * selects it, so without the column the select errors and the patient gets NO
 * appointment reminder at all -- the floating "are you coming?" card simply
 * never appears. Probed so the prompt still works, minus the memory of what
 * they answered last time.
 */
export function supportsAttendanceIntent(): Promise<boolean> {
  if (!intentProbe) {
    intentProbe = (async () => {
      try {
        const { error } = await supabase.from('appointments').select('attendance_intent').limit(1)
        return !error
      } catch {
        // A network failure is not evidence either way. Assume the narrower
        // shape, which always works, rather than caching a false positive that
        // would blank the screen for the rest of the session.
        return false
      }
    })()
  }
  return intentProbe
}

/** Only for tests, which must not inherit a cached probe from another case. */
export function resetCarePlanCapabilityCache(): void {
  measureProbe = null
  readingsProbe = null
  intentProbe = null
}
