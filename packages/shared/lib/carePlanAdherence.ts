/**
 * Day-by-day consistency with a care plan: the series the graph plots.
 *
 * lib/carePlanProgress answers "where does today stand", which is what the
 * ticking screen and the home tile need. This answers a different question --
 * "how has this person been doing" -- and it has to be a separate calculation
 * rather than that one run thirty times, because the two disagree about what a
 * weekly task means and both are right to.
 *
 *   Today's progress asks whether a twice-a-week goal has been kept twice THIS
 *   WEEK, and reports it as outstanding on Friday if it has been kept once.
 *
 *   A daily graph cannot do that. Spreading two weekly occurrences over seven
 *   days gives every day a fractional bar that is never full, so a patient who
 *   kept the plan perfectly sees a chart of partial days. Attributing both to
 *   the day they happened gives a 200% Monday and five empty days.
 *
 * So the rule here is: a day is asked about only for the occurrences actually
 * scheduled on that day. A daily task contributes its count every day. A weekly
 * or monthly task contributes only on the weekday or day-of-month the patient
 * chose for it, which is exactly the day their reminder fires. A task with no
 * chosen times is not scheduled on any particular day, so it is left out of the
 * daily series entirely and counted in the summary instead -- rather than being
 * quietly assigned to a day it was never asked for.
 *
 * `unscheduled` on the result says how many such tasks there are, so a screen
 * can state the omission instead of presenting an incomplete graph as a
 * complete one.
 *
 * Nothing here reads the network.
 */
import { fmtLocalDate } from './format'
import type { PlanTask, PlanLog, CarePlanPeriod } from './carePlanProgress'
import { isLive, slotsOf } from './carePlanProgress'

/** The columns of `care_plan_task_times` this needs. */
export interface TaskTime {
  task_id: string
  slot: number
  enabled: boolean
  day_of_week: number | null
  day_of_month: number | null
}

export interface DayPoint {
  /** 'YYYY-MM-DD', local. */
  date: string
  /** Occurrences scheduled on this day. */
  expected: number
  /** Occurrences logged. */
  done: number
  /** 0-100, or null when nothing was asked for -- a rest day is not a 0% day. */
  pct: number | null
}

export interface AdherenceSeries {
  days: DayPoint[]
  /** Consecutive days up to and including the most recent day that asked anything. */
  streak: number
  /** The longest such run anywhere in the window. */
  bestStreak: number
  /** Days that asked for something and got all of it. */
  perfectDays: number
  /** Days that asked for something at all; the denominator worth quoting. */
  activeDays: number
  /** Occurrences kept and asked for across the window. */
  done: number
  expected: number
  /** Window adherence, or null when the window asked for nothing. */
  pct: number | null
  /** Tasks left out of the daily series because no day is scheduled for them. */
  unscheduled: number
}

/** ISO weekday, 1 = Monday, matching care_plan_task_times.day_of_week. */
function isoWeekday(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1
}

/**
 * How many occurrences of one task fall on one date.
 *
 * A daily task: its full count, every day it is live. A weekly or monthly one:
 * the number of its enabled time slots that name this day. A `once` task: one,
 * on its due date.
 */
function expectedOn(
  task: PlanTask & { cadence: CarePlanPeriod },
  times: TaskTime[],
  date: Date,
  iso: string,
  planStartsOn: string,
): number {
  if (!isLive(task, iso)) return 0
  if (iso < planStartsOn) return 0

  if (task.cadence === 'once') return task.due_on === iso ? 1 : 0
  if (task.cadence === 'daily') return slotsOf(task)

  const mine = times.filter(t => t.task_id === task.id && t.enabled)
  if (!mine.length) return 0   // unscheduled; counted separately, never guessed at

  if (task.cadence === 'weekly') {
    const wd = isoWeekday(date)
    return mine.filter(t => t.day_of_week === wd).length
  }
  // monthly
  const dom = date.getDate()
  return mine.filter(t => t.day_of_month === dom).length
}

/** Tasks that repeat on a period but have no day chosen, so no day can be asked about. */
export function unscheduledTasks(tasks: PlanTask[], times: TaskTime[]): PlanTask[] {
  return tasks.filter(t => {
    if (t.cadence !== 'weekly' && t.cadence !== 'monthly') return false
    return !times.some(x => x.task_id === t.id && x.enabled
      && (t.cadence === 'weekly' ? x.day_of_week != null : x.day_of_month != null))
  })
}

/**
 * Build the daily series over the last `days` days, ending today.
 *
 * `logs` must already cover the whole window; this does no fetching, so a short
 * `logs` produces a graph that reads as a lapse rather than a missing query.
 * getAdherence below is the fetching counterpart and gets the window right.
 */
export function dailySeries(
  tasks: PlanTask[],
  times: TaskTime[],
  logs: PlanLog[],
  planStartsOn: string,
  days = 30,
  today: Date = new Date(),
): AdherenceSeries {
  const points: DayPoint[] = []

  // Logs bucketed by date once. Doing it inside the day loop turns a 30-day
  // graph into 30 passes over every log the patient has.
  const byDate = new Map<string, PlanLog[]>()
  for (const l of logs) {
    const arr = byDate.get(l.done_on)
    if (arr) arr.push(l); else byDate.set(l.done_on, [l])
  }

  const taskIds = new Set(tasks.map(t => t.id))

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const iso = fmtLocalDate(d)

    let expected = 0
    for (const t of tasks) {
      expected += expectedOn(t as PlanTask & { cadence: CarePlanPeriod }, times, d, iso, planStartsOn)
    }

    // Ticks are counted per task and capped at what that task asked for, so a
    // duplicate row -- or a tick against a task that was not scheduled today --
    // cannot push a day over 100%.
    const dayLogs = (byDate.get(iso) ?? []).filter(l => taskIds.has(l.task_id))
    let done = 0
    for (const t of tasks) {
      const cap = expectedOn(t as PlanTask & { cadence: CarePlanPeriod }, times, d, iso, planStartsOn)
      if (!cap) continue
      done += Math.min(cap, dayLogs.filter(l => l.task_id === t.id).length)
    }

    points.push({ date: iso, expected, done, pct: expected ? Math.round((done / expected) * 100) : null })
  }

  // ── the figures a screen can state ─────────────────────────────────────────

  const active = points.filter(p => p.expected > 0)
  const perfect = active.filter(p => p.done >= p.expected)

  // A day that asked for nothing neither breaks a streak nor extends it: a
  // Sunday with no scheduled dose is not a failure, and counting it as a kept
  // day would let a plan with one weekly task show a 30-day streak.
  let streak = 0
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]
    if (p.expected === 0) continue
    if (p.done >= p.expected) streak++
    else break
  }

  let bestStreak = 0, run = 0
  for (const p of points) {
    if (p.expected === 0) continue
    if (p.done >= p.expected) { run++; bestStreak = Math.max(bestStreak, run) }
    else run = 0
  }

  const done = points.reduce((s, p) => s + p.done, 0)
  const expected = points.reduce((s, p) => s + p.expected, 0)

  return {
    days: points,
    streak,
    bestStreak,
    perfectDays: perfect.length,
    activeDays: active.length,
    done,
    expected,
    pct: expected ? Math.round((done / expected) * 100) : null,
    unscheduled: unscheduledTasks(tasks, times).length,
  }
}

/**
 * A sentence about the window, written for the patient rather than about the
 * data.
 *
 * Deliberately never congratulatory about a bad week and never scolding about a
 * good one. Adherence copy that praises 40% is copy the patient stops believing,
 * and copy that scolds is copy they stop opening.
 */
export function adherenceSummary(s: AdherenceSeries): string {
  if (!s.activeDays) return 'Nothing was scheduled in this period.'
  if (s.pct == null) return 'Nothing was scheduled in this period.'
  const of = `${s.perfectDays} of ${s.activeDays} day${s.activeDays === 1 ? '' : 's'} complete`
  if (s.streak >= 3) return `${of} · ${s.streak} days running`
  return of
}

/** Coarse standing, for the one colour a bar or ring is allowed to take. */
export function adherenceTone(pct: number | null): 'good' | 'partial' | 'poor' | 'none' {
  if (pct == null) return 'none'
  if (pct >= 80) return 'good'
  if (pct >= 50) return 'partial'
  return 'poor'
}

/**
 * Collapse a long series into at most `buckets` bars, so a 90-day window still
 * fits on a phone.
 *
 * Averaged by occurrences rather than by percentage: a week containing one
 * 1-of-1 day and one 0-of-6 day is 1/7, not 50%. Averaging the day percentages
 * would weight a day with one task as heavily as a day with six.
 */
export function bucketSeries(days: DayPoint[], buckets: number): DayPoint[] {
  if (days.length <= buckets) return days
  const size = Math.ceil(days.length / buckets)
  const out: DayPoint[] = []
  for (let i = 0; i < days.length; i += size) {
    const chunk = days.slice(i, i + size)
    const expected = chunk.reduce((s, p) => s + p.expected, 0)
    const done = chunk.reduce((s, p) => s + p.done, 0)
    out.push({
      date: chunk[0].date,
      expected,
      done,
      pct: expected ? Math.round((done / expected) * 100) : null,
    })
  }
  return out
}
