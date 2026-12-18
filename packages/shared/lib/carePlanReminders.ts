import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from './supabase'
import { MEASURES, type MeasureKind } from './readings'
import { supportsMeasure } from './carePlanColumns'

/**
 * Care plan reminders, scheduled on the device.
 *
 * Local notifications rather than push: a reminder to take medication at 08:00
 * has to fire whether or not the phone has a signal, and nothing about it needs
 * the server. The times live in the database so they survive a reinstall; the
 * schedule is rebuilt from them whenever the plans are loaded.
 */

/**
 * How loudly a reminder arrives. The patient's choice, in Notifications.
 *
 * THREE CHANNELS, not one with its settings changed. Android fixes a channel's
 * sound, vibration and importance when it is created and refuses to alter them
 * afterwards -- only the name and description stay editable, and the user's own
 * tweaks in Android settings always win. So a preference is expressed by
 * scheduling onto a different channel, not by mutating one.
 *
 * The old single 'care-plan' channel is left behind deliberately rather than
 * reused: anybody who already has it has a channel whose sound is 'default',
 * and that cannot be upgraded in place. Reminders now go to one of these.
 */
export type ReminderAlertMode = 'ring' | 'vibrate' | 'silent'

const CHANNELS: Record<ReminderAlertMode, string> = {
  ring: 'care-plan-ring',
  vibrate: 'care-plan-vibrate',
  silent: 'care-plan-silent',
}

/** The bundled chime. Registered in app.json's expo-notifications `sounds`. */
const CHIME = 'care_reminder.wav'

const ALERT_KEY = 'queue.care.alertMode'

export async function getReminderAlertMode(): Promise<ReminderAlertMode> {
  try {
    const v = await AsyncStorage.getItem(ALERT_KEY)
    return v === 'vibrate' || v === 'silent' ? v : 'ring'
  } catch {
    return 'ring'
  }
}

export async function setReminderAlertMode(mode: ReminderAlertMode): Promise<void> {
  try { await AsyncStorage.setItem(ALERT_KEY, mode) } catch { /* a lost preference is not worth an error */ }
}

/**
 * Android routes sound and importance through a channel, so they have to exist
 * before anything is scheduled onto one.
 *
 * MAX rather than the HIGH this used to use. HIGH was argued for on the grounds
 * that a reminder to take a tablet is not an emergency -- true, but the
 * consequence was that it did not reliably appear OVER whatever the phone was
 * showing, which is the entire point of a reminder. MAX is what produces the
 * banner on the home screen. The ambulance alarm stays distinguishable by its
 * own sound, its longer vibration and `bypassDnd`, which this does NOT set:
 * Do Not Disturb is a deliberate choice by the patient and a medication
 * reminder is not entitled to override it.
 */
export async function ensureCarePlanChannel() {
  if (Platform.OS !== 'android') return
  await Promise.all([
    Notifications.setNotificationChannelAsync(CHANNELS.ring, {
      name: 'Care reminders (sound)',
      description: 'Medicines, tasks and vitals, with the Queue reminder chime.',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 300, 200, 300],
      enableVibrate: true,
      sound: CHIME,
      // PUBLIC so it is readable on the lock screen without unlocking, which is
      // where a reminder is most often met. The title names the measurement,
      // never a diagnosis, so this discloses nothing a lock screen should not
      // carry.
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
    }).catch(() => {}),
    Notifications.setNotificationChannelAsync(CHANNELS.vibrate, {
      name: 'Care reminders (vibrate only)',
      description: 'Medicines, tasks and vitals. Vibration, no sound.',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400],
      enableVibrate: true,
      sound: null,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
    }).catch(() => {}),
    Notifications.setNotificationChannelAsync(CHANNELS.silent, {
      name: 'Care reminders (silent)',
      description: 'Medicines, tasks and vitals. Appears quietly, no sound or vibration.',
      // DEFAULT, not MAX: silent and still jumping over what you are doing is
      // a contradiction. This one waits in the shade.
      importance: Notifications.AndroidImportance.DEFAULT,
      enableVibrate: false,
      sound: null,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
    }).catch(() => {}),
  ])
}

/** Which period the count is against. 'once' is a dated one-off. */
export type CarePlanPeriod = 'daily' | 'weekly' | 'monthly' | 'once'

export interface ReminderSlot {
  taskId: string
  planId: string
  title: string
  slot: number
  /** 'HH:MM' or 'HH:MM:SS' as stored. */
  timeOfDay: string
  enabled: boolean
  cadence: CarePlanPeriod
  /** ISO weekday, 1 = Monday. Set for a weekly task. */
  dayOfWeek?: number | null
  /** 1-28. Set for a monthly task. */
  dayOfMonth?: number | null
  /** Last day the task is asked for; null runs as long as the plan does. */
  endsOn?: string | null
  /**
   * Set when this task asks for a number. It changes what the alarm says: a
   * reminder to take a tablet only has to name the tablet, but a reminder to
   * measure something has to say what to do with the result, or the patient
   * takes the reading and leaves it on a scrap of paper.
   */
  measure?: MeasureKind | null
}

function parseTime(t: string): { hour: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})/.exec(t)
  if (!m) return null
  const hour = Number(m[1]), minute = Number(m[2])
  if (hour > 23 || minute > 59) return null
  return { hour, minute }
}

/** Stable id so a reschedule replaces the right notification rather than stacking. */
const idFor = (s: ReminderSlot) => `careplan:${s.taskId}:${s.slot}`

/**
 * The repeat rule for one occurrence.
 *
 * A weekly or monthly task cannot use a daily trigger -- it would ring every
 * day, which is how a reminder earns being switched off. Each period gets the
 * trigger that actually repeats on it, and a slot missing the day it needs is
 * skipped rather than scheduled wrongly.
 */
function triggerFor(
  s: ReminderSlot,
  at: { hour: number; minute: number },
  // Passed in rather than read here: the mode is one async read per sync, and
  // this runs once per slot.
  channelId: string,
): Notifications.NotificationTriggerInput | null {

  if (s.cadence === 'weekly') {
    if (!s.dayOfWeek) return null
    return {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      // Expo counts weekdays from Sunday = 1; the database stores ISO, Monday = 1.
      weekday: (s.dayOfWeek % 7) + 1,
      hour: at.hour, minute: at.minute, channelId,
    } as Notifications.WeeklyTriggerInput
  }

  if (s.cadence === 'monthly') {
    if (!s.dayOfMonth) return null
    return {
      type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
      day: s.dayOfMonth, hour: at.hour, minute: at.minute, channelId,
    } as Notifications.MonthlyTriggerInput
  }

  // A one-off has a due date, not a repeat; it is reminded by the plan, not here.
  if (s.cadence === 'once') return null

  return {
    type: Notifications.SchedulableTriggerInputTypes.DAILY,
    hour: at.hour, minute: at.minute, channelId,
  } as Notifications.DailyTriggerInput
}

/**
 * Rebuild the device's care-plan reminders from the given slots.
 *
 * Everything this app scheduled is cleared first, so a task the doctor stopped,
 * or a time the patient removed, cannot keep firing. Other notifications the
 * app schedules are left alone -- they are matched by the `careplan:` prefix.
 */
export async function syncCarePlanReminders(slots: ReminderSlot[]): Promise<number> {
  const perm = await Notifications.getPermissionsAsync()
  if (!perm.granted) {
    // Android 13+ will not show this prompt until a channel exists, so the
    // channels are created first -- otherwise the ask silently never appears
    // and every reminder is scheduled into a void.
    await ensureCarePlanChannel()
    const asked = await Notifications.requestPermissionsAsync()
    if (!asked.granted) return 0
  }

  await ensureCarePlanChannel()
  const mode = await getReminderAlertMode()

  const existing = await Notifications.getAllScheduledNotificationsAsync()
  await Promise.all(
    existing
      .filter(n => typeof n.identifier === 'string' && n.identifier.startsWith('careplan:'))
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
  )

  const today = new Date().toISOString().slice(0, 10)

  let scheduled = 0
  for (const s of slots) {
    if (!s.enabled) continue
    // A finished task keeps its history but stops asking. Without this, a
    // one-week course of antibiotics would go on ringing for good.
    if (s.endsOn && s.endsOn < today) continue
    const at = parseTime(s.timeOfDay)
    if (!at) continue
    try {
      const trigger = triggerFor(s, at, CHANNELS[mode])
      if (!trigger) continue
      // A measurement reminder names the measurement and asks for the number;
      // anything else names the task. Both ring on the same high-importance
      // channel, which wakes the screen and makes a sound.
      const content = s.measure
        ? {
            title: `Time to check your ${MEASURES[s.measure].label.toLowerCase()}`,
            body: 'Tap to enter the reading once you have it.',
          }
        : { title: 'Care plan', body: s.title }

      await Notifications.scheduleNotificationAsync({
        identifier: idFor(s),
        content: {
          ...content,
          // iOS takes its sound from the content; Android from the channel, and
          // setting it here as well would override the silent and vibrate
          // channels the patient chose.
          sound: Platform.OS === 'ios' ? (mode === 'ring' ? CHIME : undefined) : undefined,
          // Android pairs this with the channel importance to decide whether to
          // show the banner over what is on screen; iOS uses it for grouping.
          priority: mode === 'silent'
            ? Notifications.AndroidNotificationPriority.DEFAULT
            : Notifications.AndroidNotificationPriority.MAX,
          // Keeps the reminder in the shade until it is acted on, rather than
          // vanishing on its own, so one missed at a bad moment is still there
          // later. This is the closest Android lets a notification come to
          // "deal with me before you carry on" without a full-screen intent.
          sticky: mode !== 'silent',
          data: {
            type: 'care_plan', planId: s.planId, taskId: s.taskId, slot: s.slot,
            measure: s.measure ?? null,
          },
        },
        trigger,
      })
      scheduled++
    } catch {
      // One bad slot must not stop the rest being scheduled.
    }
  }
  return scheduled
}

/** Clear every care-plan reminder, e.g. on sign-out. */
export async function clearCarePlanReminders() {
  const existing = await Notifications.getAllScheduledNotificationsAsync()
  await Promise.all(
    existing
      .filter(n => typeof n.identifier === 'string' && n.identifier.startsWith('careplan:'))
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
  )
}

/**
 * Fire one reminder now, so the patient can hear what they have chosen.
 *
 * Worth having as a real button rather than a promise in prose: between the
 * channel, the bundled sound file, the OS permission and Android's own
 * per-channel overrides there are four places this can silently come out
 * wrong, and none of them is visible from a settings row. Scheduled two
 * seconds out rather than fired immediately, because an immediate notification
 * while the app is foregrounded is routed through the in-app handler on some
 * versions and the patient hears nothing -- two seconds is long enough to put
 * the phone down and see it arrive the way a real one does.
 *
 * Returns null on success, or a sentence to show.
 */
export async function testReminderAlert(): Promise<string | null> {
  const perm = await Notifications.getPermissionsAsync()
  if (!perm.granted) {
    await ensureCarePlanChannel()
    const asked = await Notifications.requestPermissionsAsync()
    if (!asked.granted) {
      return 'Queue is not allowed to send you notifications. Turn them on in your phone settings and try again.'
    }
  }

  await ensureCarePlanChannel()
  const mode = await getReminderAlertMode()

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: 'careplan:test',
      content: {
        title: 'Time to check your blood pressure',
        body: 'This is a test. A real reminder looks and sounds like this.',
        sound: Platform.OS === 'ios' ? (mode === 'ring' ? CHIME : undefined) : undefined,
        priority: mode === 'silent'
          ? Notifications.AndroidNotificationPriority.DEFAULT
          : Notifications.AndroidNotificationPriority.MAX,
        data: { type: 'care_plan_test' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        channelId: CHANNELS[mode],
      } as Notifications.TimeIntervalTriggerInput,
    })
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'Could not send the test reminder.'
  }
}

/**
 * Rebuild every reminder from the patient's active plans.
 *
 * Needed when the alert mode changes: the choice IS which channel the
 * reminders sit on, and the ones already queued are on the previous one. The
 * plan screens do this as part of their own load; this is the same thing
 * reachable from Notifications, which has no plans of its own to work from.
 */
export async function rescheduleFromPlans(): Promise<number> {
  const { data: plans } = await supabase
    .from('care_plans')
    .select('id, tasks:care_plan_tasks(id, title, cadence, ends_on)')
    .eq('status', 'active')

  const rows = (plans ?? []) as unknown as {
    id: string
    tasks: { id: string; title: string; cadence: CarePlanPeriod; ends_on: string | null }[] | null
  }[]

  const byTask = new Map(rows.flatMap(p =>
    (p.tasks ?? []).map(task => [task.id, { planId: p.id, task }])))
  if (byTask.size === 0) {
    await clearCarePlanReminders()
    return 0
  }

  const times = await getTaskTimes([...byTask.keys()])

  const slots: ReminderSlot[] = (times as {
    task_id: string; slot: number; time_of_day: string; enabled: boolean
    day_of_week: number | null; day_of_month: number | null
  }[]).flatMap(row => {
    const hit = byTask.get(row.task_id)
    if (!hit) return []
    return [{
      taskId: row.task_id,
      planId: hit.planId,
      title: hit.task.title,
      slot: row.slot,
      timeOfDay: row.time_of_day,
      enabled: row.enabled,
      cadence: hit.task.cadence,
      dayOfWeek: row.day_of_week,
      dayOfMonth: row.day_of_month,
      endsOn: hit.task.ends_on,
    }]
  })

  return syncCarePlanReminders(slots)
}

// ── the patient's chosen times ────────────────────────────────────────────────

/** Sensible defaults when a patient first turns a task's reminders on. */
export function defaultTimes(timesPerPeriod: number): string[] {
  const presets: Record<number, string[]> = {
    1: ['08:00'],
    2: ['08:00', '20:00'],
    3: ['08:00', '14:00', '20:00'],
    4: ['08:00', '12:00', '16:00', '20:00'],
  }
  if (presets[timesPerPeriod]) return presets[timesPerPeriod]
  // Spread the rest evenly across a waking day rather than round the clock.
  const start = 8, end = 21
  const step = (end - start) / Math.max(1, timesPerPeriod - 1)
  return Array.from({ length: timesPerPeriod }, (_, i) => {
    const h = Math.round(start + step * i)
    return `${String(Math.min(h, 23)).padStart(2, '0')}:00`
  })
}

/**
 * Default weekdays for a task happening n times a week, spread apart.
 *
 * Twice a week defaults to Monday and Thursday, not Monday and Tuesday: a goal
 * is easier to keep when its occurrences are not back to back.
 */
export function defaultDaysOfWeek(timesPerPeriod: number): number[] {
  const n = Math.min(7, Math.max(1, timesPerPeriod))
  return Array.from({ length: n }, (_, i) => Math.round((i * 7) / n) + 1)
}

/** Default days of the month, spread over the first 28 so February works too. */
export function defaultDaysOfMonth(timesPerPeriod: number): number[] {
  const n = Math.min(28, Math.max(1, timesPerPeriod))
  return Array.from({ length: n }, (_, i) => Math.round((i * 28) / n) + 1)
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export async function getTaskTimes(taskIds: string[]) {
  if (!taskIds.length) return []
  const { data } = await supabase
    .from('care_plan_task_times')
    .select('id, task_id, slot, time_of_day, enabled, day_of_week, day_of_month')
    .in('task_id', taskIds)
    .order('slot')
  return data ?? []
}

export interface TaskTimeInput {
  slot: number
  timeOfDay: string
  enabled?: boolean
  dayOfWeek?: number | null
  dayOfMonth?: number | null
}

/** Replace a task's times. Upserted on (task_id, slot) so ids stay stable. */
export async function setTaskTimes(taskId: string, times: TaskTimeInput[]): Promise<string | null> {
  const { error: delErr } = await supabase
    .from('care_plan_task_times')
    .delete()
    .eq('task_id', taskId)
    .gte('slot', times.length)
  if (delErr) return delErr.message

  if (!times.length) return null

  const { error } = await supabase.from('care_plan_task_times').upsert(
    times.map(t => ({
      task_id: taskId,
      slot: t.slot,
      time_of_day: t.timeOfDay.length === 5 ? `${t.timeOfDay}:00` : t.timeOfDay,
      enabled: t.enabled ?? true,
      day_of_week: t.dayOfWeek ?? null,
      day_of_month: t.dayOfMonth ?? null,
      updated_at: new Date().toISOString(),
    })),
    { onConflict: 'task_id,slot' },
  )
  return error?.message ?? null
}

// ── the patient's own goals ──────────────────────────────────────────────────
//
// Goals the patient sets for themselves -- "no alcohol today", "walk after
// dinner" -- kept in a care plan of their own with source='self'. They tick,
// log and remind exactly like a prescribed task; only the author differs.
//
// Everything here is scoped by RLS to the caller's own self-authored plan, so
// none of it can reach a plan a doctor wrote.

const OWN_GOALS_TITLE = 'My own goals'

/** The patient's goal list, created the first time they add something. */
export async function getOrCreateOwnGoalPlan(): Promise<{ id: string } | { error: string }> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Please sign in again.' }

  const { data: me } = await supabase.from('users').select('id').eq('auth_id', user.id).maybeSingle()
  if (!me) return { error: 'Profile not found.' }

  const { data: existing } = await supabase
    .from('care_plans')
    .select('id')
    .eq('patient_id', me.id)
    .eq('source', 'self')
    .eq('status', 'active')
    .maybeSingle()
  if (existing) return { id: existing.id }

  const { data: made, error } = await supabase
    .from('care_plans')
    .insert({
      patient_id: me.id,
      title: OWN_GOALS_TITLE,
      starts_on: new Date().toISOString().slice(0, 10),
      source: 'self',
      created_by: me.id,
    } as never)
    .select('id')
    .single()

  if (error || !made) return { error: error?.message ?? 'Could not start your goal list.' }
  return { id: made.id }
}

/** The ceiling on occurrences for each period, matching the column's CHECK. */
export const MAX_PER_PERIOD: Record<CarePlanPeriod, number> = {
  daily: 12, weekly: 7, monthly: 31, once: 1,
}

export function clampPerPeriod(cadence: CarePlanPeriod, n: number): number {
  const max = MAX_PER_PERIOD[cadence] ?? 1
  if (!Number.isFinite(n)) return 1
  return Math.min(max, Math.max(1, Math.round(n)))
}

/** The last day a task running `weeks` from today is asked for. */
export function endsOnInWeeks(weeks: number | null): string | null {
  if (weeks == null) return null
  const d = new Date()
  // Inclusive of today: "1 week" is seven days, today being the first.
  d.setDate(d.getDate() + weeks * 7 - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function addOwnGoal(input: {
  title: string
  cadence: CarePlanPeriod
  timesPerPeriod?: number
  /** How many weeks it runs for. Null or omitted means ongoing. */
  durationWeeks?: number | null
  /**
   * Set to track a vital rather than a plain habit. The task then asks for a
   * number, its reminder says so, and the value is kept as a reading.
   */
  measure?: MeasureKind | null
}): Promise<string | null> {
  const plan = await getOrCreateOwnGoalPlan()
  if ('error' in plan) return plan.error

  const { data: last } = await supabase
    .from('care_plan_tasks').select('sort_order')
    .eq('plan_id', plan.id).order('sort_order', { ascending: false }).limit(1).maybeSingle()

  const row: Record<string, unknown> = {
    plan_id: plan.id,
    title: input.title.trim().slice(0, 160),
    cadence: input.cadence,
    // Clamped here so the column's CHECK, which caps each period differently,
    // never has to answer with a database error the patient cannot read.
    times_per_period: clampPerPeriod(input.cadence, input.timesPerPeriod ?? 1),
    ends_on: endsOnInWeeks(input.durationWeeks ?? null),
    sort_order: (last?.sort_order ?? -1) + 1,
  }

  // Only named when the column is really there: `measure` arrives with
  // 20261129000001, and naming it before then makes PostgREST reject the whole
  // insert -- which would stop a patient adding ANY goal, not just a vital.
  if (input.measure && (await supportsMeasure())) row.measure = input.measure

  const { error } = await supabase.from('care_plan_tasks').insert(row as never)

  return error?.message ?? null
}

/**
 * Remove one of the patient's own goals. RLS refuses this for a prescribed
 * task, so a mistyped id cannot delete something a doctor set.
 */
export async function removeOwnGoal(taskId: string): Promise<string | null> {
  const { error } = await supabase.from('care_plan_tasks').delete().eq('id', taskId)
  return error?.message ?? null
}
