/**
 * What "done" means for a care plan, in one place.
 *
 * Two surfaces now answer the same question -- the Care plans screen, where the
 * patient ticks tasks off, and the home screen's priority tile, which tells
 * them how today stands before they open anything. Those two answers have to
 * be the same answer. A tile that says "2 of 3 done" over a screen that says
 * "1 of 4" does not read as a rounding difference; it reads as an app that does
 * not know what it asked the patient to do, and it is exactly the drift that
 * three separate hand-rolled definitions of "awaiting approval" caused in the
 * appointment system.
 *
 * So the rules live here and both screens import them. The semantics are the
 * ones the Care plans screen already had, deliberately unchanged:
 *
 *  - Each task is measured inside its OWN current period: today for a daily
 *    task, this calendar week for a weekly one, this calendar month for a
 *    monthly one. A twice-a-week goal is therefore still outstanding on Friday
 *    if it was kept once on Monday, which is the honest reading.
 *  - A `once` task is done when it has any log at all, and only asks once it is
 *    due or overdue.
 *  - A task past its `ends_on` keeps its history but stops asking, so a
 *    one-week course of antibiotics does not sit in the list for good.
 *
 * Nothing here reads the network. Callers fetch the rows; these functions only
 * decide what they mean.
 */
import { fmtLocalDate } from './format'

export type CarePlanPeriod = 'daily' | 'weekly' | 'monthly' | 'once'

/** The columns of `care_plan_tasks` these rules need. */
export interface PlanTask {
  id: string
  title: string
  cadence: CarePlanPeriod
  due_on: string | null
  times_per_period: number
  ends_on: string | null
}

/** The columns of `care_plan_task_logs` these rules need. */
export interface PlanLog { task_id: string; done_on: string; slot: number }

/**
 * The three period starts every rule below is measured against, computed once
 * so a render cannot straddle midnight halfway through counting.
 */
export interface Periods { today: string; week: string; month: string }

export function periods(now: Date = new Date()): Periods {
  // Monday, so "weekly" means once per calendar week rather than a rolling
  // seven days -- the patient's week, not the app's.
  const w = new Date(now)
  w.setDate(w.getDate() - ((w.getDay() + 6) % 7))
  return {
    today: fmtLocalDate(now),
    week: fmtLocalDate(w),
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
  }
}

/** The earliest `done_on` that still counts towards this task's current period. */
export function periodStart(task: PlanTask, p: Periods): string {
  return task.cadence === 'daily' ? p.today : task.cadence === 'weekly' ? p.week : p.month
}

/** How many separate occurrences this task asks for in one period. */
export function slotsOf(task: PlanTask): number {
  return task.cadence === 'once' ? 1 : Math.max(1, task.times_per_period ?? 1)
}

/** False once the task has run its course. */
export function isLive(task: PlanTask, today: string): boolean {
  return task.ends_on == null || task.ends_on >= today
}

/**
 * The tasks that are still asking: everything live that repeats, plus one-offs
 * due or overdue. Generic in the row type so a caller that carries extra
 * columns -- the Care plans screen also reads `sort_order` -- gets its own rows
 * back rather than this module's narrower view of them.
 */
export function dueTasks<T extends PlanTask>(tasks: T[], today: string): T[] {
  return tasks.filter(t => isLive(t, today) && (t.cadence !== 'once' || (t.due_on != null && t.due_on <= today)))
}

/** The log that satisfies one occurrence of the current period, if there is one. */
export function slotLog<L extends PlanLog>(
  logs: L[], task: PlanTask, slot: number, p: Periods,
): L | undefined {
  if (task.cadence === 'once') return logs.find(l => l.task_id === task.id)
  const from = periodStart(task, p)
  return logs.find(l => l.task_id === task.id && l.done_on >= from && l.slot === slot)
}

/**
 * Where today stands: occurrences asked for, and occurrences kept. Counted over
 * `dueTasks` so a finished course and a one-off that is not due yet are absent
 * from both figures rather than dragging the ratio down.
 */
export function todayProgress(tasks: PlanTask[], logs: PlanLog[], p: Periods): { due: number; done: number } {
  const due = dueTasks(tasks, p.today)
  let askedFor = 0, kept = 0
  for (const task of due) {
    const n = slotsOf(task)
    askedFor += n
    for (let slot = 0; slot < n; slot++) if (slotLog(logs, task, slot, p)) kept++
  }
  return { due: askedFor, done: kept }
}

/**
 * The whole plan as one percentage, each task against its own period. Null when
 * the plan asks for nothing right now, so a caller can leave the bar off rather
 * than draw a confident 0%.
 */
export function planProgress(
  tasks: PlanTask[], logs: PlanLog[], p: Periods, startsOn: string,
): number | null {
  let expected = 0, done = 0
  for (const task of tasks) {
    if (!isLive(task, p.today)) continue
    const per = slotsOf(task)
    if (task.cadence === 'once') {
      if (task.due_on && task.due_on <= p.today) {
        expected += 1
        done += logs.some(l => l.task_id === task.id) ? 1 : 0
      }
      continue
    }
    // Never count ticks from before the plan itself began.
    const from = [periodStart(task, p), startsOn].sort()[1]
    expected += per
    done += Math.min(per, logs.filter(l => l.task_id === task.id && l.done_on >= from).length)
  }
  return expected ? Math.round((done / expected) * 100) : null
}

/** The earliest `done_on` any caller needs to fetch to evaluate every rule above. */
export function logsSince(p: Periods): string {
  return p.week < p.month ? p.week : p.month
}
