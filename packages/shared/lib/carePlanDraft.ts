import { fmtLocalDate } from './format'

/**
 * The care plan a doctor is part-way through writing: its duration arithmetic,
 * its draft shape, and the checks the form runs before it sends.
 *
 * In lib/ and not beside the fields that render it, because none of this needs
 * React and all of it is worth testing. The component file imports ThemeContext,
 * which imports AsyncStorage, which is a null native module under jest -- so
 * logic that lives next to the fields is logic that cannot be tested without a
 * native-module shim, and "1 month from 31 March" is exactly the sort of thing
 * that should be pinned by a test rather than by a careful read.
 *
 * Deliberately free of imports from api.ts and the component kit: both reach
 * the Supabase client. `satisfies` checks in CarePlanFields.tsx keep these
 * local shapes honest against `Schedule` and `NewCarePlanTask`.
 */

// ── duration ──────────────────────────────────────────────────────────────────

export type DurationUnit = 'days' | 'weeks' | 'months' | 'ongoing'

export const DURATION_UNITS: { key: DurationUnit; label: string }[] = [
  { key: 'days',    label: 'days' },
  { key: 'weeks',   label: 'weeks' },
  { key: 'months',  label: 'months' },
  { key: 'ongoing', label: 'Ongoing' },
]

export interface Duration { count: string; unit: DurationUnit }

/**
 * The last day the plan runs, or null for an open-ended one.
 *
 * Months are added as calendar months, not as 30-day blocks: a three-month
 * plan started on the 15th should end on the 15th, which is what a patient
 * reading "3 months" expects and what a hospital reviewing the plan means.
 * Day-of-month overflow (the 31st in a 30-day month) is clamped rather than
 * rolled into the next month, so "1 month from 31 March" is 30 April and not
 * 1 May.
 */
export function endsOnFor(start: Date, d: Duration): string | null {
  if (d.unit === 'ongoing') return null
  const n = Math.round(Number(d.count))
  if (!Number.isFinite(n) || n <= 0) return null
  if (d.unit === 'months') {
    const end = new Date(start)
    const day = end.getDate()
    // Park on the 1st before shifting the month, or the shift itself overflows:
    // setMonth on 31 March lands in May, not April.
    end.setDate(1)
    end.setMonth(end.getMonth() + n)
    const lastOfMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()
    end.setDate(Math.min(day, lastOfMonth))
    return fmtLocalDate(end)
  }
  const days = d.unit === 'days' ? n : n * 7
  return fmtLocalDate(new Date(start.getTime() + days * 86400000))
}

/** "30 days", "1 week", "ongoing" -- for a bottom bar or a summary line. */
export function durationText(d: Duration): string {
  if (d.unit === 'ongoing') return 'ongoing'
  const n = Math.round(Number(d.count))
  if (!Number.isFinite(n) || n <= 0) return 'no duration set'
  const unit = n === 1 ? d.unit.replace(/s$/, '') : d.unit
  return `${n} ${unit}`
}

// ── draft ─────────────────────────────────────────────────────────────────────

export type DraftCadence = 'daily' | 'weekly' | 'monthly' | 'once'

let seq = 0
const nextId = () => `cpt${++seq}`

export interface TaskDraft {
  id: string
  title: string
  /** YYYY-MM-DD. Only meaningful when cadence is 'once'. */
  dueOn: string
  cadence: DraftCadence
  timesPerPeriod: number
  /** Null means it runs as long as the plan does. */
  durationWeeks: number | null
}

export const blankTask = (title = ''): TaskDraft => ({
  id: nextId(), title, dueOn: '',
  cadence: 'daily', timesPerPeriod: 1,
  // Null is "as long as the plan": the common case, and what every task did
  // before a task could end on its own.
  durationWeeks: null,
})

export interface CarePlanDraft {
  title: string
  condition: string
  notes: string
  duration: Duration
  tasks: TaskDraft[]
}

export const emptyDraft = (title = ''): CarePlanDraft => ({
  title, condition: '', notes: '',
  duration: { count: '4', unit: 'weeks' },
  tasks: [blankTask()],
})

/** The tasks with something written in them -- what gets counted and sent. */
export const filledTasks = (d: CarePlanDraft) => d.tasks.filter(x => x.title.trim())

/** One task as /api/care-plans takes it. Structurally a `NewCarePlanTask`. */
export interface DraftTaskPayload {
  title: string
  cadence: DraftCadence
  dueOn?: string
  timesPerPeriod?: number
  durationWeeks?: number | null
}

/**
 * Why `measure` is not here. The catalogue knows that "Check blood pressure"
 * collects a BP reading, and a task carrying that would wire the care plan
 * straight into the vitals tracker instead of putting a tick box beside it.
 * `care_plan_tasks.measure` exists only in 20261122000001, which is not applied
 * to production, and /api/care-plans whitelists the task fields it accepts, so
 * a measure sent from here would be dropped without a word. The data sits in
 * the catalogue ready for the day both change; it is not pretended at.
 */
export function toCreateTasks(d: CarePlanDraft): DraftTaskPayload[] {
  return filledTasks(d).map(x => ({
    title: x.title.trim(),
    cadence: x.cadence,
    ...(x.cadence === 'once'
      ? { dueOn: x.dueOn.trim() }
      : { timesPerPeriod: x.timesPerPeriod, durationWeeks: x.durationWeeks }),
  }))
}

/**
 * What stops this draft being sent, in the words the doctor sees, or null.
 *
 * Every one of these is also enforced server-side. Checking here is so the
 * doctor finds out before the round trip and with the offending activity named,
 * rather than from "One-off tasks need a due date" about a plan with four.
 */
export function draftProblem(d: CarePlanDraft): string | null {
  if (!d.title.trim()) return 'Give the plan a name.'
  const tasks = filledTasks(d)
  if (tasks.length === 0) return 'Add at least one activity.'
  const undated = tasks.find(x => x.cadence === 'once' && !x.dueOn.trim())
  if (undated) return `"${undated.title.trim()}" happens once, so it needs a date.`
  if (d.duration.unit !== 'ongoing') {
    const n = Math.round(Number(d.duration.count))
    if (!Number.isFinite(n) || n <= 0) return 'Say how long the plan runs, or set it to ongoing.'
  }
  return null
}
