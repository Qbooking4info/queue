/**
 * What the app should be asking the patient for right now, and the adherence
 * history behind it.
 *
 * This module is the data behind two surfaces:
 *
 *   the floating prompt on the home screen -- one card per thing that is due,
 *   tickable (and enterable, when the task asks for a reading) without leaving
 *   the screen the patient is already on;
 *
 *   the consistency graph -- the same plans and ticks, read over a window.
 *
 * Both live here because they are the same query. Reading the plans twice, once
 * per surface, is how the home tile and the Care plans screen came to disagree
 * about today before lib/carePlanProgress was extracted; the fix held because
 * one module owns the question.
 */
import { supabase } from './supabase'
import { carePlanTaskColumns, supportsReadings, supportsAttendanceIntent } from './carePlanColumns'
import { fmtLocalDate, todayLocalDate } from './format'
import {
  periods, logsSince, slotsOf, slotLog, isLive,
  type PlanTask, type PlanLog, type CarePlanPeriod,
} from './carePlanProgress'
import { dailySeries, type AdherenceSeries, type TaskTime } from './carePlanAdherence'
import { MEASURES, type MeasureKind } from './readings'

/** A task row with everything the prompt and the graph need. */
export interface DuePlanTask extends PlanTask {
  cadence: CarePlanPeriod
  /** What reading the task asks for, or null for a plain tick. */
  measure: MeasureKind | null
}

export interface PlanBundle {
  id: string
  /**
   * Whose plan this is.
   *
   * Carried rather than assumed to be the signed-in user: a caretaker's
   * current_patient_ids() covers their dependents too, so this query returns
   * the dependent's plans alongside their own. Without this field a reading
   * entered from the prompt would be filed under whoever was holding the
   * phone, which puts a child's blood sugar in their parent's medical record.
   */
  patientId: string
  title: string
  source: 'clinical' | 'self'
  condition: string | null
  starts_on: string
  ends_on: string | null
  next_check_in: string | null
  hospitalName: string | null
  doctorName: string | null
  tasks: DuePlanTask[]
}

/** One thing the patient is being asked for, right now. */
export interface TaskPrompt {
  kind: 'task'
  /** Stable across renders and across a reload, so a dismissal sticks. */
  id: string
  planId: string
  /** Whose record the tick and any reading belong in. See PlanBundle.patientId. */
  patientId: string
  planTitle: string
  taskId: string
  title: string
  /** Which occurrence of the period this is. */
  slot: number
  /** How many occurrences the period asks for, for "2 of 3". */
  slots: number
  /** 'HH:MM' it was scheduled for, or null when the patient set no time. */
  at: string | null
  /** The reading this task wants with its tick, or null for a plain tick. */
  measure: MeasureKind | null
  /** Set when the scheduled time has already gone by. */
  overdue: boolean
  /** A doctor wrote this task, as opposed to the patient setting it themselves. */
  clinical: boolean
}

/** An appointment the patient has not yet said whether they are coming to. */
export interface AppointmentPrompt {
  kind: 'appointment'
  id: string
  appointmentId: string
  hospitalName: string | null
  date: string
  startTime: string | null
  endTime: string | null
  /** 2, 1 or 0 days away. */
  daysAway: number
  /**
   * What they said last time, if they have answered this appointment before --
   * when a hospital booked it for them, they were asked there and then, which
   * could have been weeks ago. Carried so the prompt can open with "You said
   * you were coming -- still able to make it?" rather than asking a question
   * they will remember answering.
   */
  previousIntent: 'attending' | 'reschedule' | 'not_attending' | null
}

export type Prompt = TaskPrompt | AppointmentPrompt

const HHMM = (t: string) => t.slice(0, 5)

/**
 * Read every active plan with its tasks, chosen times and recent logs.
 *
 * No patient id: RLS scopes care_plans to the caller, to whoever a caretaker is
 * managing, and -- since 20261129000001 -- to a caregiver's clients. Passing an
 * id would let a screen ask for somebody it has no standing to see and get an
 * empty list that looks like "no plans" rather than "not allowed".
 *
 * For a caregiver looking at one named client, pass that client's id as
 * `onlyPatientId`: it narrows an already-authorised read, it does not widen one.
 */
export async function loadPlans(onlyPatientId?: string): Promise<{
  plans: PlanBundle[]
  times: TaskTime[]
  logs: PlanLog[]
}> {
  const p = periods()

  let q = supabase.from('care_plans')
    .select(`id, patient_id, title, source, condition, starts_on, ends_on, next_check_in,
             hospital:hospitals(name), doctor:doctors(full_name),
             tasks:care_plan_tasks(${await carePlanTaskColumns()})`)
    .eq('status', 'active')
    .lte('starts_on', p.today)
    .or(`ends_on.is.null,ends_on.gte.${p.today}`)
    .order('created_at', { ascending: false })
  if (onlyPatientId) q = q.eq('patient_id', onlyPatientId)

  const { data, error } = await q
  if (error || !data?.length) return { plans: [], times: [], logs: [] }

  const raw = data as unknown as {
    id: string; patient_id: string; title: string; source: 'clinical' | 'self'; condition: string | null
    starts_on: string; ends_on: string | null; next_check_in: string | null
    hospital: { name: string } | null; doctor: { full_name: string | null } | null
    tasks: (DuePlanTask & { sort_order: number })[] | null
  }[]

  const plans: PlanBundle[] = raw.map(r => ({
    id: r.id,
    patientId: r.patient_id,
    title: r.title,
    source: r.source,
    condition: r.condition,
    starts_on: r.starts_on,
    ends_on: r.ends_on,
    next_check_in: r.next_check_in,
    hospitalName: r.hospital?.name ?? null,
    doctorName: r.doctor?.full_name ?? null,
    tasks: (r.tasks ?? []).slice().sort((a, b) => a.sort_order - b.sort_order),
  }))

  const taskIds = plans.flatMap(pl => pl.tasks.map(t => t.id))
  if (!taskIds.length) return { plans, times: [], logs: [] }

  // The graph's window is wider than today's, so the logs query is driven by
  // the widest caller rather than by what the prompt alone needs.
  const since = logsSince(p)
  const graphFrom = fmtLocalDate(new Date(Date.now() - 89 * 86_400_000))
  const [timesRes, logsRes] = await Promise.all([
    supabase.from('care_plan_task_times')
      .select('task_id, slot, enabled, day_of_week, day_of_month, time_of_day')
      .in('task_id', taskIds).order('slot'),
    supabase.from('care_plan_task_logs')
      .select('task_id, done_on, slot')
      .in('task_id', taskIds)
      .gte('done_on', graphFrom < since ? graphFrom : since),
  ])

  return {
    plans,
    times: (timesRes.data ?? []) as unknown as TaskTime[],
    logs: (logsRes.data ?? []) as unknown as PlanLog[],
  }
}

/** The chosen clock times, which loadPlans fetches but TaskTime does not carry. */
interface TaskTimeWithClock extends TaskTime { time_of_day: string }

/**
 * The prompts that are live right now.
 *
 * `graceMinutes` is why a prompt does not appear the instant the clock turns:
 * an 08:00 dose asked about at 08:00:01 interrupts somebody who is in the
 * middle of taking it. A small grace means the card arrives once they have had
 * a chance to do it unprompted, which is the behaviour that keeps the card from
 * becoming something to swipe away.
 *
 * A slot with no chosen time is due all day, and is never marked overdue: the
 * patient never said when, so the app is in no position to say they are late.
 */
export function promptsFor(
  plans: PlanBundle[],
  times: TaskTime[],
  logs: PlanLog[],
  now: Date = new Date(),
  graceMinutes = 5,
): TaskPrompt[] {
  const p = periods(now)
  const clock = times as TaskTimeWithClock[]
  const minutesNow = now.getHours() * 60 + now.getMinutes()
  const out: TaskPrompt[] = []

  for (const plan of plans) {
    for (const task of plan.tasks) {
      if (!isLive(task, p.today)) continue
      if (task.cadence === 'once' && !(task.due_on && task.due_on <= p.today)) continue

      const mine = clock.filter(t => t.task_id === task.id)
      const n = slotsOf(task)

      // Only ask on a day this task is actually scheduled for. Without this a
      // Monday-only weekly task would prompt every day of the week.
      if (task.cadence === 'weekly' || task.cadence === 'monthly') {
        const scheduledToday = mine.some(t => t.enabled && (
          task.cadence === 'weekly'
            ? t.day_of_week === (((now.getDay() + 6) % 7) + 1)
            : t.day_of_month === now.getDate()
        ))
        // A task with no chosen day is asked about once in its period rather
        // than every day of it, which would be seven identical cards.
        if (!scheduledToday && mine.length) continue
      }

      for (let slot = 0; slot < n; slot++) {
        if (slotLog(logs, task, slot, p)) continue           // already kept

        const t = mine.find(x => x.slot === slot)
        if (t && !t.enabled) continue                         // patient silenced this dose

        const at = t?.time_of_day ? HHMM(t.time_of_day) : null
        if (at) {
          const [h, m] = at.split(':').map(Number)
          if (minutesNow < h * 60 + m + graceMinutes) continue  // not yet
        }

        out.push({
          kind: 'task',
          id: `task:${task.id}:${slot}:${p.today}`,
          planId: plan.id,
          patientId: plan.patientId,
          planTitle: plan.title,
          taskId: task.id,
          title: task.title,
          slot,
          slots: n,
          at,
          measure: task.measure ?? null,
          // "Overdue" only where the patient themselves set a time and it has
          // been more than an hour.
          overdue: at ? minutesNow > Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) + 60 : false,
          clinical: plan.source === 'clinical',
        })
      }
    }
  }

  // The thing that has been waiting longest, first; a plain tick before a
  // reading, because it is the one that takes two seconds.
  return out.sort((a, b) =>
    Number(b.overdue) - Number(a.overdue)
    || (a.at ?? '99:99').localeCompare(b.at ?? '99:99')
    || Number(!!a.measure) - Number(!!b.measure))
}

/**
 * Appointments inside the two-day window that still need an answer.
 *
 * The server sends the reminder; this is the same question asked inside the app,
 * so somebody who never opens a notification still gets asked.
 *
 * "Still needs an answer" is NOT the same as "never answered", and that was a
 * real gap. When a hospital or a doctor books for a patient the app asks them
 * there and then whether they are coming -- which may be three weeks before the
 * day. An answer given then says what they expected three weeks ago, and the
 * question worth asking two days out is whether it is still true. So an earlier
 * answer no longer silences the prompt: what silences it is an answer given
 * INSIDE the window.
 *
 * The window start is computed from the appointment's own date rather than from
 * today, so the same answer keeps the prompt down for the whole run-up instead
 * of expiring a day later.
 *
 * An appointment already answered `not_attending` is left alone whenever it was
 * said: "are you still not coming?" is not a question, and a patient who
 * changes their mind cancels or rebooks rather than being nagged into it.
 */
const REMINDER_DAYS = 2

export async function appointmentPrompts(patientId: string): Promise<AppointmentPrompt[]> {
  const today = todayLocalDate()
  const until = fmtLocalDate(new Date(Date.now() + REMINDER_DAYS * 86_400_000))

  // `attendance_intent` arrives with 20261129000001. Naming it before the
  // column exists makes PostgREST reject the whole select, which did not
  // degrade the reminder -- it removed it. The patient got no "are you coming?"
  // card at all, which is the opposite of what this feature is for.
  const hasIntent = await supportsAttendanceIntent()
  const columns = hasIntent
    ? 'id, appointment_date, start_time, end_time, status, attendance_intent, hospital:hospitals(name)'
    : 'id, appointment_date, start_time, end_time, status, hospital:hospitals(name)'

  const { data } = await supabase
    .from('appointments')
    .select(columns)
    .eq('patient_id', patientId)
    .gte('appointment_date', today)
    .lte('appointment_date', until)
    .order('appointment_date')

  const rows = (data ?? []) as unknown as {
    id: string; appointment_date: string; start_time: string | null; end_time: string | null
    status: string; attendance_intent: string | null; hospital: { name: string } | null
  }[]

  const live = rows.filter(a => !['cancelled', 'completed', 'no_show'].includes(a.status))
  if (live.length === 0) return []

  // Which of these have been answered since their own window opened. One query
  // for the lot rather than one each: this runs on every home-screen load.
  //
  // `appointment_responses` is from the same migration. Without it nobody can
  // have answered anything, so an empty map is the correct answer rather than a
  // degraded one -- every live appointment in the window gets asked, which is
  // exactly right when no answer can have been recorded.
  const { data: responses } = hasIntent
    ? await supabase
        .from('appointment_responses')
        .select('appointment_id, created_at')
        .in('appointment_id', live.map(a => a.id))
    : { data: null }

  const answeredAt = new Map<string, string>()
  for (const r of (responses ?? []) as { appointment_id: string; created_at: string }[]) {
    const prev = answeredAt.get(r.appointment_id)
    if (!prev || r.created_at > prev) answeredAt.set(r.appointment_id, r.created_at)
  }

  return live
    .filter(a => {
      // Said no: taken at their word, whenever they said it.
      if (a.attendance_intent === 'not_attending') return false

      const windowOpens = new Date(a.appointment_date + 'T00:00:00')
      windowOpens.setDate(windowOpens.getDate() - REMINDER_DAYS)
      const last = answeredAt.get(a.id)

      // No response row at all but an intent on the appointment means the
      // answer predates the responses table (or was written by a staff screen
      // that only set the column). Treat it as an old answer and ask again,
      // which is the whole point of this pass.
      if (!last) return true
      return new Date(last) < windowOpens
    })
    .map(a => ({
      kind: 'appointment' as const,
      id: `appt:${a.id}`,
      appointmentId: a.id,
      hospitalName: a.hospital?.name ?? null,
      date: a.appointment_date,
      startTime: a.start_time ? HHMM(a.start_time) : null,
      endTime: a.end_time ? HHMM(a.end_time) : null,
      daysAway: Math.round(
        (new Date(a.appointment_date + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86_400_000,
      ),
      previousIntent: (a.attendance_intent as AppointmentPrompt['previousIntent']) ?? null,
    }))
}

// ── ticking ──────────────────────────────────────────────────────────────────

/**
 * Record one occurrence as kept, with its reading when the task asks for one.
 *
 * The reading is written first and the tick points at it. The other order would
 * leave a tick claiming a measurement that failed to save, which reads as a
 * completed task with no number behind it -- worse than no tick at all, because
 * the patient believes it is recorded.
 */
export async function keepOccurrence(input: {
  patientId: string
  planId: string
  taskId: string
  slot: number
  measure?: MeasureKind | null
  value?: number
  value2?: number | null
  unit?: string
  note?: string | null
  /**
   * When it was actually done, if not now. A patient ticking off this
   * morning's dose at bedtime, or entering a reading they wrote on paper
   * yesterday, is recording something true about a different moment -- and
   * stamping it `now` would make the adherence chart a record of when they
   * opened the app rather than of when they took their medicine.
   *
   * `doneOn` is the date the occurrence belongs to and is what adherence
   * counts; `doneAt` is the moment within it. Both default to now.
   */
  doneOn?: string
  doneAt?: Date
}): Promise<string | null> {
  const doneOn = input.doneOn ?? todayLocalDate()
  let readingId: string | null = null

  // `care_plan_task_logs.reading_id` and `patient_readings` both arrive with
  // 20261129000001. Until it is applied, naming the column makes PostgREST
  // reject the whole insert -- which silently broke EVERY tick, not just the
  // ones carrying a number.
  const canStoreReadings = await supportsReadings()

  if (input.measure) {
    if (!canStoreReadings) {
      return 'Recording numbers is not switched on yet. You can still tick this off.'
    }
    if (input.value == null || !Number.isFinite(input.value)) {
      return `Enter your ${MEASURES[input.measure].label.toLowerCase()} to tick this off.`
    }
    const { saveReading } = await import('./readings')
    const saved = await saveReading(input.patientId, {
      kind: input.measure,
      value: input.value,
      value2: input.value2 ?? null,
      unit: input.unit,
      note: input.note ?? null,
      taskId: input.taskId,
      takenAt: input.doneAt,
    })
    if ('error' in saved) return saved.error
    readingId = saved.id
  }

  const row: Record<string, unknown> = {
    task_id: input.taskId,
    plan_id: input.planId,
    slot: input.slot,
    done_on: doneOn,
  }
  // Only sent when the patient chose a moment; otherwise the column default
  // (now()) is left to do its job.
  if (input.doneAt) row.done_at = input.doneAt.toISOString()
  if (canStoreReadings) row.reading_id = readingId

  const { error } = await supabase.from('care_plan_task_logs').insert(row as never)

  if (error) {
    // The unique index on (task_id, done_on, slot) means a double tap races to
    // the same row. The patient's intent was satisfied either way, so this is
    // not an error to show them. It also fires when they back-date a tick onto
    // a day already recorded, which is worth saying out loud.
    if (error.code === '23505') {
      return input.doneOn && input.doneOn !== todayLocalDate()
        ? 'That one is already recorded for that day.'
        : null
    }
    return error.message
  }
  return null
}

/** Undo one occurrence. The reading, if any, is left in place deliberately. */
export async function undoOccurrence(taskId: string, slot: number, doneOn = todayLocalDate()): Promise<string | null> {
  // A reading is a measurement that was genuinely taken; unticking says "I had
  // not done this", not "that blood pressure never happened". Deleting it would
  // silently remove a data point from the trend the doctor reads.
  const { error } = await supabase.from('care_plan_task_logs')
    .delete().eq('task_id', taskId).eq('slot', slot).eq('done_on', doneOn)
  return error?.message ?? null
}

// ── the graph ────────────────────────────────────────────────────────────────

export interface PlanAdherence { plan: PlanBundle; series: AdherenceSeries }

/**
 * Per-plan and combined consistency over a window.
 *
 * Combined is computed from every plan's tasks at once rather than by averaging
 * the per-plan percentages: a plan with one task would otherwise count as much
 * as a plan with nine.
 */
export async function getAdherence(days = 30, onlyPatientId?: string): Promise<{
  perPlan: PlanAdherence[]
  combined: AdherenceSeries | null
}> {
  const { plans, times, logs } = await loadPlans(onlyPatientId)
  if (!plans.length) return { perPlan: [], combined: null }

  const perPlan = plans.map(plan => ({
    plan,
    series: dailySeries(plan.tasks, times, logs, plan.starts_on, days),
  }))

  const allTasks = plans.flatMap(p => p.tasks)
  // The earliest plan start, so a day before any plan began asks for nothing
  // rather than being counted as a miss against a plan that did not exist.
  const earliest = plans.map(p => p.starts_on).sort()[0]
  const combined = dailySeries(allTasks, times, logs, earliest, days)

  return { perPlan, combined }
}
