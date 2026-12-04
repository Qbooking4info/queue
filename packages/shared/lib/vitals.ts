/**
 * Vitals the patient has chosen to track, and how often.
 *
 * Built on the care-plan tables rather than on new ones, because a tracked
 * vital IS a recurring task that asks for a number -- which is exactly what
 * `care_plan_tasks` with a `measure` already models. Doing it that way means
 * the cadence rules, the reminder times, the alarm scheduling, the adherence
 * maths and the RLS all come for free and behave identically to a vital a
 * doctor prescribes. A separate `tracked_vitals` table would have been a second
 * implementation of all of that, drifting from the first.
 *
 * The patient sees none of that: to them it is "track my blood pressure", and
 * the plan it lives in is the same hidden "own goals" plan their other
 * self-set habits use.
 *
 * Storage needs `care_plan_tasks.measure` and `patient_readings`, both from
 * migration 20261129000001. Until that is applied `listTrackedVitals` returns
 * empty and the screen says so, rather than failing.
 */
import { supabase } from './supabase'
import { MEASURES, type MeasureKind } from './readings'
import { supportsMeasure, supportsReadings } from './carePlanColumns'
import {
  getOrCreateOwnGoalPlan, addOwnGoal, removeOwnGoal, setTaskTimes, defaultTimes,
  type CarePlanPeriod,
} from './carePlanReminders'

export interface TrackedVital {
  taskId: string
  planId: string
  measure: MeasureKind
  /** The measure's own label, e.g. "Blood pressure". */
  label: string
  cadence: CarePlanPeriod
  timesPerPeriod: number
  /** 'HH:MM' reminder times already set for it. */
  times: string[]
}

/** Whether vitals tracking can work at all against this database. */
export async function vitalsAvailable(): Promise<boolean> {
  const [measure, readings] = await Promise.all([supportsMeasure(), supportsReadings()])
  return measure && readings
}

/**
 * Everything this patient is tracking.
 *
 * Reads only the own-goals plan: a vital a doctor put in a prescribed plan is
 * part of that plan and is managed there, not unpicked from it here.
 */
export async function listTrackedVitals(): Promise<TrackedVital[]> {
  if (!(await supportsMeasure())) return []

  const plan = await getOrCreateOwnGoalPlan()
  if ('error' in plan) return []

  const { data, error } = await supabase
    .from('care_plan_tasks')
    .select('id, plan_id, title, cadence, times_per_period, measure, sort_order')
    .eq('plan_id', plan.id)
    .not('measure', 'is', null)
    .order('sort_order')

  if (error || !data) return []

  const rows = data as unknown as {
    id: string; plan_id: string; cadence: CarePlanPeriod
    times_per_period: number; measure: MeasureKind
  }[]
  if (rows.length === 0) return []

  const { data: timeRows } = await supabase
    .from('care_plan_task_times')
    .select('task_id, time_of_day, enabled')
    .in('task_id', rows.map(r => r.id))

  const byTask = new Map<string, string[]>()
  for (const t of (timeRows ?? []) as { task_id: string; time_of_day: string; enabled: boolean }[]) {
    if (!t.enabled) continue
    const list = byTask.get(t.task_id) ?? []
    list.push(t.time_of_day.slice(0, 5))
    byTask.set(t.task_id, list)
  }

  return rows.map(r => ({
    taskId: r.id,
    planId: r.plan_id,
    measure: r.measure,
    label: MEASURES[r.measure]?.label ?? r.measure,
    cadence: r.cadence,
    timesPerPeriod: r.times_per_period,
    times: (byTask.get(r.id) ?? []).sort(),
  }))
}

/**
 * Start tracking a vital, with reminder times.
 *
 * The times are written as well as the task, because a tracked vital with no
 * reminder is a note-to-self the patient will not keep -- the whole value of
 * this over writing it in a book is that it asks.
 */
export async function trackVital(input: {
  measure: MeasureKind
  cadence: CarePlanPeriod
  timesPerPeriod: number
  /** 'HH:MM' values. Omitted, sensible times are spread across the day. */
  times?: string[]
}): Promise<string | null> {
  if (!(await supportsMeasure())) {
    return 'Tracking vitals is not switched on yet.'
  }

  const measure = MEASURES[input.measure]
  if (!measure) return 'Unknown measurement.'

  const already = await listTrackedVitals()
  if (already.some(v => v.measure === input.measure)) {
    // Adding it twice would mean two reminders and two rows for one thing. The
    // screen hides an already-tracked vital, so this is the backstop.
    return `You are already tracking your ${measure.label.toLowerCase()}.`
  }

  const error = await addOwnGoal({
    title: `Check ${measure.label.toLowerCase()}`,
    cadence: input.cadence,
    timesPerPeriod: input.timesPerPeriod,
    measure: input.measure,
  })
  if (error) return error

  // Find the task that was just created to attach the times to. `addOwnGoal`
  // returns only an error, and widening it is a change to every other caller.
  const fresh = await listTrackedVitals()
  const made = fresh.find(v => v.measure === input.measure)
  if (!made) return null

  const times = input.times?.length ? input.times : defaultTimes(input.timesPerPeriod)
  // Slot is the index: one row per reminder time, upserted on (task_id, slot)
  // so re-timing keeps the same rows rather than accumulating new ones.
  return setTaskTimes(made.taskId, times.map((t, i) => ({ slot: i, timeOfDay: t, enabled: true })))
}

/** Stop tracking. The readings already taken are kept -- they are history. */
export async function untrackVital(taskId: string): Promise<string | null> {
  return removeOwnGoal(taskId)
}

/** Change how often, and at what times, without losing the readings. */
export async function retimeVital(
  taskId: string,
  times: string[],
): Promise<string | null> {
  return setTaskTimes(taskId, times.map((t, i) => ({ slot: i, timeOfDay: t, enabled: true })))
}
