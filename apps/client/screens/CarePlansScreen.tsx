import { useCallback, useEffect, useState } from 'react'
import { View, ScrollView, Pressable, TouchableOpacity, RefreshControl, ActivityIndicator, Modal, Switch, TextInput } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { supabase } from '@queue/shared/lib/supabase'
import {
  getTaskTimes, setTaskTimes, syncCarePlanReminders,
  defaultTimes, defaultDaysOfWeek, defaultDaysOfMonth, WEEKDAY_LABELS,
  addOwnGoal, removeOwnGoal,
  type ReminderSlot, type CarePlanPeriod,
} from '@queue/shared/lib/carePlanReminders'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, Row, Hair, SectionHead, Stat, Btn, BottomBar,
  Empty, IconBtn, Sheet, Collapse,
} from '@queue/shared/components/q'
import { SchedulePicker, durationLabel, type Schedule } from '@queue/shared/components/ui/SchedulePicker'
import { ReadingEntry, emptyReading, RecordTaskSheet, type ReadingValue } from '@queue/shared/components/care'
import { keepOccurrence } from '@queue/shared/lib/carePlanDue'
import { carePlanTaskColumns, supportsReadings } from '@queue/shared/lib/carePlanColumns'
import { todayLocalDate } from '@queue/shared/lib/format'
import { CalendarPicker } from '@queue/shared/components/CalendarPicker'
import { TimePicker } from '@queue/shared/components/booking/TimePicker'
import { MEASURES, type MeasureKind } from '@queue/shared/lib/readings'
// The rules for what "done" means live in shared/lib/carePlanProgress so this
// screen and the home screen's priority tile cannot drift apart on them.
import {
  periods, logsSince, slotsOf, dueTasks, slotLog, todayProgress, planProgress,
} from '@queue/shared/lib/carePlanProgress'
// "This week" and the streak are the same arithmetic the progress graph uses, so
// they come from the same module rather than being counted again here. Two
// screens disagreeing about a streak is worse than neither showing one.
import { dailySeries } from '@queue/shared/lib/carePlanAdherence'
import { getReadingSeries, formatReading, bandOf, MEASURES as M, type Reading } from '@queue/shared/lib/readings'
import { Mono } from '@queue/shared/components/q'

interface Props { navigation: any }

// v3.1 My Care > Care plans (p-careplan). Plans come from the hospital (web Care
// Plans); the patient ticks tasks here. Each tick is one care_plan_task_logs row
// (RLS: own active plans, today or yesterday, within the plan's dates), timed by
// the server. Caretakers see the plans of whoever they're managing.

/**
 * The groups, in order. Hospital plans first: they are the ones somebody else
 * is waiting on, and a patient's own goal is theirs to keep at their own pace.
 */
const PLAN_GROUPS = [
  ['clinical', 'From your hospital'],
  ['self',     'Your own goals'],
] as const

type Cadence = CarePlanPeriod
interface Task { id: string; title: string; cadence: Cadence; due_on: string | null; sort_order: number; times_per_period: number; ends_on: string | null; measure: MeasureKind | null }
interface TaskTime { id: string; task_id: string; slot: number; time_of_day: string; enabled: boolean; day_of_week: number | null; day_of_month: number | null }
interface Plan {
  // Whose plan it is. A caretaker's current_patient_ids() covers their
  // dependents, so this screen lists the dependent's plans too, and a reading
  // entered against one belongs in the dependent's record -- not in the
  // caretaker's, which is where user.id would have put it.
  patient_id: string;
  id: string; title: string; source: 'clinical' | 'self'; condition: string | null; notes: string | null; starts_on: string; ends_on: string | null
  next_check_in: string | null; hospital: { name: string } | null; doctor: { full_name: string | null } | null; tasks: Task[]
}
interface Log { id: string; task_id: string; plan_id: string; done_on: string; slot: number }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const fmt = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/**
 * How often, in the words the patient chose it with: the count and the period
 * together. "Twice a week" reads as a commitment; "weekly, 2" reads as a field.
 */
function freqLabel(task: Task): string {
  if (task.cadence === 'once') return `Due ${task.due_on ? fmt(task.due_on) : 'soon'}`
  const n = Math.max(1, task.times_per_period ?? 1)
  const period = task.cadence === 'daily' ? 'day' : task.cadence === 'weekly' ? 'week' : 'month'
  if (n === 1) return task.cadence === 'daily' ? 'Every day' : `Once a ${period}`
  if (n === 2) return `Twice a ${period}`
  return `${n} times a ${period}`
}

/** The caption under one tick box: whatever of day and time the patient has set. */
function slotWhen(task: Task, at?: { time_of_day: string; day_of_week: number | null; day_of_month: number | null }): string {
  if (!at) return ''
  const time = at.time_of_day.slice(0, 5)
  if (task.cadence === 'weekly' && at.day_of_week) return `${WEEKDAY_LABELS[at.day_of_week - 1]} ${time}`
  if (task.cadence === 'monthly' && at.day_of_month) return `${ordinal(at.day_of_month)} ${time}`
  return time
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][n % 100] ?? 'th'
  return `${n}${s}`
}

export function CarePlansScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const [plans, setPlans] = useState<Plan[] | null>(null)
  /** Why the list is empty, when it is empty because something broke. */
  const [loadError, setLoadError] = useState<string | null>(null)
  const [logs, setLogs] = useState<Log[]>([])
  const [times, setTimes] = useState<TaskTime[]>([])
  const [editing, setEditing] = useState<Task | null>(null)
  const [adding, setAdding] = useState(false)
  /**
   * Which plan is unfolded. One at a time: the point of folding is that the
   * tasks of the plan being worked on are on screen without the others pushing
   * them off it, and every plan open is the layout this replaced.
   *
   * Null until the plans load, then the first one -- a patient with a single
   * plan should never have to open it, and a patient with three opens the top
   * one, which is the hospital plan.
   */
  const [openPlan, setOpenPlan] = useState<string | null>(null)
  /**
   * The plan whose "Record something" sheet is open.
   *
   * Distinct from `recording` below, which is the per-task, per-slot tick
   * opened from a task row. This one is the door from the plan itself: pick
   * the task, then say when.
   */
  const [recordPlan, setRecordPlan] = useState<Plan | null>(null)
  /** Whether patient_readings exists yet -- see lib/carePlanColumns. */
  const [canRecordReadings, setCanRecordReadings] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  /** The occurrence whose reading is being entered, if any. */
  const [recording, setRecording] = useState<{ plan: Plan; task: Task; slot: number } | null>(null)
  /**
   * Recent readings, keyed by measure.
   *
   * Only the measures this patient's plans actually ask for are fetched. A plan
   * about blood pressure has no reason to pull a weight series, and showing an
   * empty "Weight" section under a BP plan invites the patient to think they
   * were supposed to be weighing themselves.
   */
  const [readings, setReadings] = useState<Partial<Record<MeasureKind, Reading[]>>>({})

  // Computed once per render so a count cannot straddle midnight halfway
  // through. Ticks are measured against each task's own period, so the logs
  // have to reach back to whichever period began earlier.
  const P = periods()
  const today = P.today
  /**
   * How far back to read logs.
   *
   * `logsSince` returns the start of the current week or month, whichever is
   * earlier -- the window the per-period tick counts need. That is between 1 and
   * 31 days depending on the date, which is fine for "done this period" and
   * useless for "this week" and a streak: on the first Monday of a month it
   * reaches back exactly one day, and the week figure would read 0 of 14.
   *
   * So the query also reaches back 30 days. The extra rows cost nothing and
   * change no existing figure, because slotLog filters every log against its
   * own task's period start -- an older log is already ignored by the tick
   * counts and is only visible to the adherence series, which wants it.
   */
  const since = (() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    const thirty = ymd(d)
    const periodic = logsSince(P)
    return periodic < thirty ? periodic : thirty
  })()

  const load = useCallback(async () => {
    // `measure` only when the column exists. Asking for it unconditionally was
    // the bug that made this screen blank: PostgREST rejects the whole select
    // when one embedded column is unknown, the error branch below set an empty
    // list, and every plan the patient had disappeared -- while the home
    // screen, whose query happens not to ask for `measure`, still showed one.
    const taskCols = await carePlanTaskColumns()
    const { data, error } = await supabase.from('care_plans')
      .select(`id, patient_id, title, source, condition, notes, starts_on, ends_on, next_check_in, hospital:hospitals(name), doctor:doctors(full_name), tasks:care_plan_tasks(${taskCols})`)
      .eq('status', 'active').order('created_at', { ascending: false })
    if (error) {
      // Still swallowed rather than thrown -- but no longer silent. A blank
      // care-plan screen and a care-plan screen that failed to load are
      // different things and the patient is entitled to know which.
      console.warn('[CarePlansScreen] load failed:', error.message)
      setLoadError(error.message)
      setPlans([]); setRefreshing(false); return
    }
    setLoadError(null)
    const ps = ((data ?? []) as any[]).map(p => ({ ...p, tasks: (p.tasks ?? []).sort((a: Task, b: Task) => a.sort_order - b.sort_order) })) as Plan[]
    setPlans(ps)
    // Open the first plan, and keep whichever one was open across a refresh --
    // a pull-to-refresh that folded the plan the patient was ticking would
    // throw away their place on the screen.
    setOpenPlan(cur => (cur && ps.some(p => p.id === cur) ? cur : ps[0]?.id ?? null))
    if (ps.length) {
      const { data: l } = await supabase.from('care_plan_task_logs').select('id, task_id, plan_id, done_on, slot')
        .in('plan_id', ps.map(p => p.id)).gte('done_on', since)
      setLogs((l ?? []) as Log[])

      // Reminder times, and the device schedule rebuilt from them. Done on every
      // load so a task the doctor stopped, or a time changed on another device,
      // stops ringing here without the patient doing anything.
      const taskIds = ps.flatMap(p => p.tasks.map(t => t.id))
      const rows = await getTaskTimes(taskIds)
      setTimes(rows as any)

      const byTask = new Map(ps.flatMap(p => p.tasks.map(t => [t.id, { plan: p, task: t }])))
      const slots: ReminderSlot[] = (rows as any[])
        .map(r => {
          const hit = byTask.get(r.task_id)
          if (!hit) return null
          return {
            taskId: r.task_id, planId: hit.plan.id, title: hit.task.title,
            slot: r.slot, timeOfDay: r.time_of_day, enabled: r.enabled,
            cadence: hit.task.cadence, dayOfWeek: r.day_of_week, dayOfMonth: r.day_of_month,
            endsOn: hit.task.ends_on,
          }
        })
        .filter(Boolean) as ReminderSlot[]
      syncCarePlanReminders(slots).catch(() => {})

      // One request per measure the plans track, in parallel. Readings belong to
      // the patient rather than the plan, so they are fetched per measure and
      // not per plan -- a caretaker looking at two plans for the same person
      // should not see the same blood-pressure series twice.
      const measures = Array.from(new Set(
        ps.flatMap(pl => pl.tasks.map(tk => tk.measure).filter(Boolean)),
      )) as MeasureKind[]
      if (measures.length) {
        // Whose readings. The caretaker case again: these plans may belong to a
        // dependent, and the series has to come from that person's record.
        const patientIds = Array.from(new Set(ps.map(pl => pl.patient_id)))
        const entries = await Promise.all(measures.map(async k => {
          const rows = await Promise.all(patientIds.map(id => getReadingSeries(id, k, 14).catch(() => [] as Reading[])))
          // Newest first, so the card can show the last few without sorting again.
          const flat = rows.flat().sort((a, b) => b.taken_at.localeCompare(a.taken_at))
          return [k, flat] as const
        }))
        setReadings(Object.fromEntries(entries.filter(([, v]) => v.length)) as Partial<Record<MeasureKind, Reading[]>>)
      } else setReadings({})
    } else { setLogs([]); setTimes([]); setReadings({}) }
    setRefreshing(false)
  }, [since])

  useFocusEffect(useCallback(() => { load() }, [load]))

  // Probed once; cached for the session in lib/carePlanColumns.
  useEffect(() => { supportsReadings().then(setCanRecordReadings) }, [])

  const doneLog = (task: Task, slot = 0) => slotLog(logs, task, slot, P)

  async function toggle(plan: Plan, task: Task, slot = 0) {
    if (busy) return
    const existing = doneLog(task, slot)

    // A task whose plan asks for a reading cannot be satisfied by a tap: the
    // tick and the number are one event, and a tick without it would record
    // "I checked my blood pressure" with no blood pressure. Untick still works
    // as a tap, since removing a tick needs nothing typed.
    if (!existing && task.measure) {
      setRecording({ plan, task, slot })
      return
    }

    setBusy(`${task.id}:${slot}`)
    if (existing && existing.done_on >= ymd(new Date(Date.now() - 86_400_000))) {
      const { error } = await supabase.from('care_plan_task_logs').delete().eq('id', existing.id)
      if (error) Alert.alert('Could not update', error.message)
    } else if (!existing) {
      // done_on is the patient's local calendar date (REP-052), and slot says
      // which occurrence of the period it is -- both, or a tick lands on the
      // wrong day for anyone off UTC, or overwrites another dose.
      const { error } = await supabase.from('care_plan_task_logs')
        .insert({ task_id: task.id, plan_id: plan.id, done_on: today, slot })
      if (error) Alert.alert('Could not tick', 'Try again in a moment.')
      else haptics.success()
    }
    await load()
    setBusy(null)
  }


  return (
    <Screen>
      <AppBar
        title="Care plans"
        onBack={() => navigation.goBack()}
        right={
          <Btn small variant="ghost" label="Progress" icon="stats-chart-outline"
            onPress={() => navigation.navigate('CareProgress')} />
        }
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
          <Text style={{ fontSize: 13.5, lineHeight: 20, color: t.q.ink60 }}>
            Tick off today&apos;s tasks. Your hospital sees your progress.
          </Text>
        </View>

        {/* Vitals get their own door, above the plans rather than inside one.
            Tracking your own blood pressure is something a patient decides to
            do, often with no prescribed plan at all -- so a patient with no
            plan had nowhere to put a reading, and a patient with one had to
            know that "task" and "vital" were the same idea. */}
        <Card>
          <Row
            icon="pulse-outline"
            iconTone="teal"
            title="Track vitals"
            sub="Blood pressure, blood sugar, weight — with a reminder when it is due"
            chevron
            onPress={() => { haptics.tap(); navigation.navigate('TrackVitals') }}
          />
        </Card>
        <View style={{ height: 12 }} />

        {plans == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
        ) : plans.length === 0 ? (
          <Card>
            {/* "No plan yet" and "we could not load your plans" look identical
                to a patient and are not the same thing. A patient whose doctor
                set a plan last week, told it they have none, concludes the
                doctor never did it. */}
            {loadError ? (
              <Empty
                icon="cloud-offline-outline"
                title="Could not load your plans"
                body="This is a problem at our end, not a sign that you have none. Pull down to try again."
                action="Try again"
                onAction={() => { setPlans(null); load() }}
              />
            ) : (
              <Empty
                icon="checkbox-outline"
                title="No plan yet"
                body="Your hospital or doctor can set one after a visit — for blood pressure, diabetes or recovery. You can also set a goal of your own right now."
                action="Set your own goal"
                onAction={() => setAdding(true)}
              />
            )}
          </Card>
        ) : PLAN_GROUPS.map(([source, heading]) => {
          const group = plans.filter(p => p.source === source)
          if (group.length === 0) return null
          return (
            <View key={source}>
              {/* One heading per group, not per plan. With two hospital plans
                  the old layout printed "From your hospital" twice, which read
                  as two separate sections rather than two plans from the same
                  place -- and a patient on three plans scrolled past the same
                  heading three times before reaching today's tasks. */}
              <SectionHead calm title={heading} meta={group.length > 1 ? String(group.length) : undefined} />
              {group.map(p => {
          const pct = planProgress(p.tasks, logs, P, p.starts_on)
          const due = dueTasks(p.tasks, today)
          const { due: dueToday, done: doneToday } = todayProgress(p.tasks, logs, P)
          // Seven days, this plan's own tasks and logs. `week.expected` counts
          // only occurrences actually scheduled on a day, so a plan with no
          // chosen reminder times reports 0 of 0 rather than inventing a
          // denominator -- and `unscheduled` says how many tasks that left out.
          const week = dailySeries(p.tasks, times, logs, p.starts_on, 7)

          return (
            <View key={p.id}>
              {/* Each plan folds. A patient on a blood-pressure plan, a
                  diabetes plan and two goals of their own had four plan cards,
                  four stat strips and four task lists stacked down one screen,
                  and the thing they opened the screen to do -- tick today's
                  tasks -- was below all of it. The count stays in the heading
                  of a closed one, so a fold never hides whether anything is
                  outstanding. */}
              <Collapse
                calm
                title={p.title}
                meta={dueToday > 0 ? `${doneToday}/${dueToday} today` : undefined}
                open={openPlan === p.id}
                onToggle={() => { haptics.tap(); setOpenPlan(cur => (cur === p.id ? null : p.id)) }}>
              <Card>
                <View style={{ padding: 14, gap: 6 }}>
                  <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink60 }}>
                    {[p.condition, p.doctor?.full_name, p.hospital?.name].filter(Boolean).join(' · ')
                      || 'A goal you set yourself'}
                  </Text>
                  {pct != null && (
                    <View
                      accessibilityLabel={`${pct} percent of this plan done so far`}
                      style={{ height: 6, borderRadius: 3, backgroundColor: t.q.muted, overflow: 'hidden', marginTop: 6 }}>
                      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: t.q.primary }} />
                    </View>
                  )}

                  {/* The daily action, at the top of the plan rather than
                      buried among its task rows. A plan is read once and acted
                      on every day, so what somebody opens it for is "record
                      that I did it", not "remind me what it says". */}
                  <View style={{ marginTop: 10 }}>
                    <Btn
                      grow
                      label="Record something"
                      icon="add-circle-outline"
                      variant="secondary"
                      onPress={() => { haptics.tap(); setRecordPlan(p) }}
                    />
                  </View>
                  {!!p.notes && (
                    <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink70, marginTop: 4 }}>{p.notes}</Text>
                  )}
                </View>

                <Hair inset={0} />
                {/* The handoff's two figures, plus the check-in date.
                    "Today" moved to the Today heading below, where the tasks it
                    counts actually are -- it was being read twice, once here as
                    a figure and once there as a list, and the two could differ
                    by a tap. */}
                <View style={{ flexDirection: 'row' }}>
                  <Stat
                    label="This week"
                    value={week.expected > 0 ? `${week.done} of ${week.expected}` : '—'}
                    note={week.expected > 0 ? 'kept' : 'nothing scheduled'}
                  />
                  <Stat
                    label="Streak"
                    value={week.streak > 0 ? week.streak : '—'}
                    unit={week.streak > 0 ? (week.streak === 1 ? 'day' : 'days') : undefined}
                    note={week.streak > 0 ? 'in a row' : 'start today'}
                    tone={week.streak > 0 ? 'green' : undefined}
                  />
                  <Stat
                    label="Next check-in"
                    value={p.next_check_in ? fmt(p.next_check_in).replace(/,/g, '') : '—'}
                    note={p.next_check_in ? 'with your doctor' : 'none set'}
                    last
                  />
                </View>
              </Card>

              <SectionHead title={dueToday > 0 ? `Today · ${doneToday} of ${dueToday} done` : 'Today'} />
              <Card>
                {due.length === 0 ? (
                  <Row icon="checkmark-done-outline" iconTone="green" title="Nothing due today"
                    sub="Come back tomorrow" />
                ) : due.map((task, i) => {
                  const per = slotsOf(task)
                  const mine = times.filter(x => x.task_id === task.id)
                  const remindersOn = mine.some(x => x.enabled)
                  return (
                    <View key={task.id}>
                      {i > 0 && <Hair />}
                      <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontSize: 15, fontWeight: '600', color: t.q.ink }}>{task.title}</Text>
                            <Text style={{ fontSize: 12, color: t.q.ink60, marginTop: 2 }}>
                              {[
                                freqLabel(task),
                                // Said on the row, so the patient knows before
                                // tapping that this one wants a number -- a tap
                                // that opens a keypad unannounced reads as a
                                // misfire.
                                task.measure ? `records ${MEASURES[task.measure].label.toLowerCase()}` : null,
                                task.ends_on ? `until ${fmt(task.ends_on)}` : null,
                              ].filter(Boolean).join(' · ')}
                            </Text>
                          </View>

                          {p.source === 'self' && (
                            <IconBtn
                              name="trash-outline" label={`Remove ${task.title}`} size={17} color={t.q.ink60}
                              onPress={() => Alert.alert('Remove goal?', task.title, [
                                { text: 'Keep', style: 'cancel' },
                                {
                                  text: 'Remove', style: 'destructive', onPress: async () => {
                                    const err = await removeOwnGoal(task.id)
                                    if (err) Alert.alert('Could not remove', err)
                                    else { haptics.success(); await load() }
                                  },
                                },
                              ])}
                            />
                          )}

                          {task.cadence !== 'once' && (
                            <Btn
                              label={remindersOn ? 'Reminders on' : 'Remind me'}
                              variant={remindersOn ? 'ghost' : 'secondary'}
                              small
                              icon={remindersOn ? 'alarm' : 'alarm-outline'}
                              onPress={() => setEditing(task)}
                            />
                          )}
                        </View>

                        {/* One box per occurrence, each ticked on its own, with
                            the time under it when the patient has set one. */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                          {Array.from({ length: per }).map((_, slot) => {
                            const done = !!doneLog(task, slot)
                            const key = `${task.id}:${slot}`
                            const at = mine.find(x => x.slot === slot)
                            return (
                              <Pressable
                                key={slot}
                                onPress={() => toggle(p, task, slot)}
                                disabled={busy === key}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: done, busy: busy === key }}
                                accessibilityLabel={`${task.title}${per > 1 ? `, ${slot + 1} of ${per}` : ''}${slotWhen(task, at) ? ` — ${slotWhen(task, at)}` : ''}`}
                                style={{ alignItems: 'center', gap: 4, minWidth: 56 }}>
                                <View style={{
                                  width: 40, height: 40, borderRadius: 12, borderWidth: 2,
                                  alignItems: 'center', justifyContent: 'center',
                                  borderColor: done ? t.q.primary : t.q.line,
                                  backgroundColor: done ? t.q.primary : 'transparent',
                                }}>
                                  {busy === key
                                    ? <ActivityIndicator size="small" color={done ? '#FFFFFF' : t.q.primary} />
                                    : done ? <Ionicons name="checkmark" size={22} color={t.q.onPrimary} /> : null}
                                </View>
                                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: done ? '700' : '400', color: done ? t.q.primary : t.q.ink60 }}>
                                  {slotWhen(task, at) || (per > 1 ? `#${slot + 1}` : 'Done')}
                                </Text>
                              </Pressable>
                            )
                          })}
                        </View>
                      </View>
                    </View>
                  )
                })}
              </Card>
              </Collapse>
            </View>
          )
              })}
            </View>
          )
        })}

        {/* Readings.
            Outside the plans loop on purpose: a reading belongs to the person,
            not to the plan that asked for it, so two plans tracking blood
            pressure must not show the same series twice.

            The last four of each measure, newest first. Four because the point
            here is "is this moving", which needs more than one number and far
            less than a chart -- the chart is a tap away on Progress, and
            putting one here would make this screen about the graph rather than
            about what is due today. */}
        {Object.keys(readings).length > 0 && (
          <>
            <SectionHead title="Readings" action="See progress"
              onAction={() => navigation.navigate('CareProgress')} />
            {(Object.keys(readings) as MeasureKind[]).map(kind => {
              const rows = readings[kind] ?? []
              if (!rows.length) return null
              return (
                <View key={kind} style={{ marginBottom: 10 }}>
                  <Card>
                    <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 2 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: t.q.ink }}>{M[kind].label}</Text>
                    </View>
                    {rows.slice(0, 4).map((r, i) => {
                      const band = bandOf(r)
                      // Only an out-of-band reading is coloured. Tinting every
                      // normal one green turns the colour into decoration, and
                      // then the one that matters reads as just another row.
                      const tone = band === 'normal' ? undefined
                        : band === 'high' ? t.q.red
                        : band === 'raised' ? t.q.amber
                        : t.q.blue
                      return (
                        <View key={r.id}>
                          {i > 0 && <Hair />}
                          <View style={{
                            flexDirection: 'row', alignItems: 'center', gap: 12,
                            paddingHorizontal: 14, paddingVertical: 10, minHeight: 48,
                          }}>
                            <Text style={{ flex: 1, fontSize: 13, color: t.q.ink60 }}>
                              {new Date(r.taken_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                            </Text>
                            {/* Self-reported readings are marked as such. A
                                doctor reading this screen over the patient's
                                shoulder should not mistake a home number for a
                                clinic one. */}
                            {r.source !== 'patient' && (
                              <Text style={{ fontSize: 11, color: t.q.ink60 }}>
                                {r.source === 'caregiver' ? 'caregiver' : 'clinic'}
                              </Text>
                            )}
                            <Mono size={14} weight="700" color={tone ?? t.q.ink}>{formatReading(r)}</Mono>
                          </View>
                        </View>
                      )
                    })}
                  </Card>
                </View>
              )
            })}
          </>
        )}
      </Body>

      {!!recordPlan && (
        <RecordTaskSheet
          patientId={recordPlan.patient_id}
          planId={recordPlan.id}
          planTitle={recordPlan.title}
          tasks={recordPlan.tasks.map(task => ({
            id: task.id,
            title: task.title,
            measure: (task as { measure?: any }).measure ?? null,
          }))}
          canRecordReadings={canRecordReadings}
          onClose={() => setRecordPlan(null)}
          onRecorded={load}
        />
      )}

      {!!plans?.length && (
        <BottomBar>
          <Btn grow label="Add a goal of your own" icon="add" onPress={() => setAdding(true)} />
        </BottomBar>
      )}

      {adding && (
        <AddGoalSheet
          onClose={() => setAdding(false)}
          onSaved={async () => { setAdding(false); await load() }}
        />
      )}

      {editing && (
        <TimesSheet
          task={editing}
          current={times.filter(x => x.task_id === editing.id)}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load() }}
        />
      )}

      {recording && (
        <RecordAndTickSheet
          plan={recording.plan}
          task={recording.task}
          slot={recording.slot}
          onClose={() => setRecording(null)}
          onSaved={async () => { setRecording(null); haptics.success(); await load() }}
        />
      )}
    </Screen>
  )
}

/**
 * Ticking a task that asks for a number.
 *
 * The reading and the tick are saved as one action by keepOccurrence, which
 * writes the reading first and points the tick at it -- so a tick never claims
 * a measurement that failed to save. Same code path as the floating prompt on
 * the home screen, so the two cannot record it differently.
 */
function RecordAndTickSheet({ plan, task, slot, onClose, onSaved }: {
  plan: Plan
  task: Task
  slot: number
  onClose: () => void
  onSaved: () => void
}) {
  const { theme: t } = useTheme()
  const m = MEASURES[task.measure!]
  const [value, setValue] = useState<ReadingValue>(emptyReading(task.measure!))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // When it was actually measured. Defaults to now, which is usually right --
  // but a reading written on paper this morning and typed in at night belongs
  // to the morning, and stamping it `now` would put the wrong number against
  // the wrong part of the day on the trend the clinic reads.
  const [takenDate, setTakenDate] = useState(todayLocalDate())
  const [takenTime, setTakenTime] = useState(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })
  const [whenOpen, setWhenOpen] = useState(false)

  const ready = value.value != null && (m.fields.length < 2 || value.value2 != null)

  const takenAt = () => {
    const [y, mo, d] = takenDate.split('-').map(Number)
    const [hh, mm] = takenTime.split(':').map(Number)
    return new Date(y, (mo ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0)
  }

  const save = async () => {
    setBusy(true); setError(null)
    const err = await keepOccurrence({
      patientId: plan.patient_id,
      planId: plan.id,
      taskId: task.id,
      slot,
      measure: task.measure,
      value: value.value ?? undefined,
      value2: value.value2,
      unit: value.unit,
      doneOn: takenDate,
      doneAt: takenAt(),
    })
    setBusy(false)
    if (err) { setError(err); return }
    onSaved()
  }

  if (whenOpen) {
    return (
      <Sheet title="When was this taken?" sub={task.title} onClose={() => setWhenOpen(false)}>
        <ScrollView style={{ maxHeight: 440 }}>
          <View style={{ gap: 14 }}>
            <TimePicker
              value={takenTime}
              onChange={v => setTakenTime(v ?? takenTime)}
              allowEarliest={false}
              label="Time"
              fromHour={0}
              toHour={24}
              stepMinutes={30}
            />
            <CalendarPicker
              value={takenDate}
              onChange={setTakenDate}
              minDate="2000-01-01"
              maxDate={todayLocalDate()}
              theme={t}
            />
            <Btn grow label="Use this time" onPress={() => setWhenOpen(false)} />
          </View>
        </ScrollView>
      </Sheet>
    )
  }

  const whenLabel = `${takenDate === todayLocalDate() ? 'Today' : takenDate} at ${takenTime}`

  return (
    <Sheet title={task.title} sub={m.label} onClose={onClose}>
      <View style={{ gap: 16 }}>
        <ReadingEntry kind={task.measure!} value={value} onChange={setValue} autoFocus
          onSubmit={ready ? save : undefined} />
        <Row
          icon="time-outline"
          title="Taken"
          right={<Text style={{ fontSize: 14, fontWeight: '700', color: t.q.ink }}>{whenLabel}</Text>}
          chevron
          onPress={() => setWhenOpen(true)}
        />
        {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}
        <Btn grow label="Save and tick off" icon="checkmark" loading={busy} disabled={!ready} onPress={save} />
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
          Kept in your readings as well as ticked off here, so it builds into a trend your clinic
          can read.
        </Text>
      </View>
    </Sheet>
  )
}

/**
 * Where the patient says *when*. The plan fixed how many times, and the period;
 * these are the days and hours inside it, each silenceable on its own.
 *
 * Half-hour steps rather than a free clock: "08:17" is not a schedule anyone
 * keeps, and a row of 48 options is faster to set than a keyboard.
 */
function TimesSheet({ task, current, onClose, onSaved }: {
  task: Task
  current: TaskTime[]
  onClose: () => void
  onSaved: () => void
}) {
  const { theme: t } = useTheme()
  const per = Math.max(1, task.times_per_period ?? 1)
  const weekly = task.cadence === 'weekly'
  const monthly = task.cadence === 'monthly'

  const [rows, setRows] = useState(() => {
    const dows = defaultDaysOfWeek(per)
    const doms = defaultDaysOfMonth(per)
    return Array.from({ length: per }, (_, slot) => {
      const hit = current.find(c => c.slot === slot)
      return {
        slot,
        time: hit ? hit.time_of_day.slice(0, 5) : defaultTimes(per)[slot] ?? '08:00',
        enabled: hit ? hit.enabled : true,
        dayOfWeek: hit?.day_of_week ?? dows[slot] ?? 1,
        dayOfMonth: hit?.day_of_month ?? doms[slot] ?? 1,
      }
    })
  })
  const [saving, setSaving] = useState(false)

  const patch = (slot: number, p: Partial<(typeof rows)[number]>) =>
    setRows(list => list.map(x => (x.slot === slot ? { ...x, ...p } : x)))

  const OPTIONS = Array.from({ length: 48 }, (_, i) => {
    const h = Math.floor(i / 2), m = i % 2 ? '30' : '00'
    return `${String(h).padStart(2, '0')}:${m}`
  })

  async function save() {
    setSaving(true)
    const err = await setTaskTimes(task.id, rows.map(r => ({
      slot: r.slot,
      timeOfDay: r.time,
      enabled: r.enabled,
      dayOfWeek: weekly ? r.dayOfWeek : null,
      dayOfMonth: monthly ? r.dayOfMonth : null,
    })))
    setSaving(false)
    if (err) { haptics.error(); Alert.alert('Could not save', err); return }
    haptics.success()
    onSaved()
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: t.cardBg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 14, maxHeight: '82%' }}>
          <View style={{ gap: 3 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: t.textPrimary }}>Remind me</Text>
            <Text style={{ fontSize: 13, color: t.textMuted }} numberOfLines={2}>
              {task.title} · {freqLabel(task)}
            </Text>
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 16 }}>
            {rows.map((r, i) => (
              <View key={r.slot} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: t.textPrimary }}>
                    {per > 1 ? `${i + 1} of ${per}` : 'When'}
                    {weekly ? ` · ${WEEKDAY_LABELS[r.dayOfWeek - 1]}` : monthly ? ` · ${ordinal(r.dayOfMonth)}` : ''} · {r.time}
                  </Text>
                  <Switch
                    value={r.enabled}
                    onValueChange={v => patch(r.slot, { enabled: v })}
                    trackColor={{ true: t.accent, false: t.cardBorder }}
                  />
                </View>

                {/* Which day, when the period is longer than a day. A weekly or
                    monthly reminder with no day has nothing to ring on. */}
                {weekly && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, opacity: r.enabled ? 1 : 0.45 }}>
                    {WEEKDAY_LABELS.map((lbl, idx) => {
                      const on = r.dayOfWeek === idx + 1
                      return (
                        <TouchableOpacity key={lbl} disabled={!r.enabled}
                          onPress={() => { haptics.tap(); patch(r.slot, { dayOfWeek: idx + 1 }) }}
                          accessibilityRole="button" accessibilityState={{ selected: on }}
                          style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 99, borderWidth: 1,
                            borderColor: on ? t.accentBorder : t.cardBorder, backgroundColor: on ? t.accentBg : t.inputBg }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: on ? t.accent : t.textMuted }}>{lbl}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                )}

                {monthly && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    style={{ flexGrow: 0, flexShrink: 0, opacity: r.enabled ? 1 : 0.45 }}
                    contentContainerStyle={{ gap: 6 }}>
                    {/* Up to the 28th only, so the reminder happens in February too. */}
                    {Array.from({ length: 28 }, (_, k) => k + 1).map(d => {
                      const on = r.dayOfMonth === d
                      return (
                        <TouchableOpacity key={d} disabled={!r.enabled}
                          onPress={() => { haptics.tap(); patch(r.slot, { dayOfMonth: d }) }}
                          accessibilityRole="button" accessibilityState={{ selected: on }}
                          accessibilityLabel={ordinal(d)}
                          style={{ minWidth: 38, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, borderWidth: 1,
                            borderColor: on ? t.accentBorder : t.cardBorder, backgroundColor: on ? t.accentBg : t.inputBg }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: on ? t.accent : t.textMuted }}>{d}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                )}

                <ScrollView horizontal showsHorizontalScrollIndicator={false}
                  style={{ flexGrow: 0, flexShrink: 0, opacity: r.enabled ? 1 : 0.45 }}
                  contentContainerStyle={{ gap: 8 }}>
                  {OPTIONS.map(opt => {
                    const on = r.time === opt
                    return (
                      <TouchableOpacity key={opt} disabled={!r.enabled}
                        onPress={() => { haptics.tap(); patch(r.slot, { time: opt }) }}
                        accessibilityRole="button" accessibilityState={{ selected: on }}
                        style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1,
                          borderColor: on ? t.accentBorder : t.cardBorder, backgroundColor: on ? t.accentBg : t.inputBg }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: on ? t.accent : t.textMuted }}>{opt}</Text>
                      </TouchableOpacity>
                    )
                  })}
                </ScrollView>
              </View>
            ))}
          </ScrollView>

          <Text style={{ fontSize: 12, color: t.textMuted, lineHeight: 17 }}>
            Reminders ring on this phone. They keep working without a signal, and
            stop on their own when the plan ends.
          </Text>

          <View style={{ gap: 9 }}>
            <Btn label={saving ? 'Saving…' : 'Save reminders'} onPress={save} loading={saving} />
            <Btn label="Cancel" variant="secondary" onPress={onClose} disabled={saving} />
          </View>
        </View>
      </View>
    </Modal>
  )
}

/**
 * A goal the patient sets for themselves -- "no alcohol today", "walk after
 * dinner". It behaves exactly like a prescribed task once saved: ticked the
 * same way, remindable the same way. Only the author differs, and RLS keeps
 * these separate from anything a doctor wrote.
 */
function AddGoalSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { theme: t } = useTheme()
  const [title, setTitle] = useState('')
  const [sched, setSched] = useState<Schedule>({ cadence: 'daily', timesPerPeriod: 1, durationWeeks: null })
  const [saving, setSaving] = useState(false)

  // Starting points, not a fixed menu. Chosen to cover the common shapes: a
  // thing to avoid, a thing to do, and a thing to do several times a day.
  const SUGGESTIONS = [
    'No alcohol today',
    'No smoking today',
    'Walk 30 minutes',
    'Drink 2 litres of water',
    'Take blood pressure reading',
    '30 minutes of exercise',
  ]

  async function save() {
    if (!title.trim()) return
    setSaving(true)
    const err = await addOwnGoal({
      title,
      cadence: sched.cadence,
      timesPerPeriod: sched.timesPerPeriod,
      durationWeeks: sched.durationWeeks,
    })
    setSaving(false)
    if (err) { haptics.error(); Alert.alert('Could not add', err); return }
    haptics.success()
    onSaved()
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: t.cardBg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 16, maxHeight: '86%' }}>
          <View style={{ gap: 3 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: t.textPrimary }}>Your own goal</Text>
            <Text style={{ fontSize: 13, color: t.textMuted, lineHeight: 18 }}>
              Something you want to hold yourself to. It sits alongside your doctor&apos;s plan
              and only you can see it.
            </Text>
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 16 }} keyboardShouldPersistTaps="handled">
            <TextInput
              value={title} onChangeText={setTitle} autoFocus
              placeholder="e.g. No alcohol today"
              placeholderTextColor={t.textMuted}
              style={{ borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
                backgroundColor: t.inputBg, borderColor: t.inputBorder, color: t.textPrimary }}
            />

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {SUGGESTIONS.map(x => (
                <TouchableOpacity key={x} onPress={() => { haptics.tap(); setTitle(x) }}
                  accessibilityRole="button"
                  style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 99, borderWidth: 1,
                    borderColor: t.cardBorder, backgroundColor: t.inputBg }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: t.textMuted }}>{x}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <SchedulePicker value={sched} onChange={setSched} />

            <Text style={{ fontSize: 12, color: t.textMuted, lineHeight: 17 }}>
              {durationLabel(sched.durationWeeks) === 'Ongoing'
                ? 'This goal keeps going until you remove it.'
                : 'It stops on its own when the time is up — the ticks you have made stay.'}
              {' '}You can set the days and times, and turn reminders on, once it is added.
            </Text>

          </ScrollView>

          <View style={{ gap: 9 }}>
            <Btn label={saving ? 'Adding…' : 'Add goal'} onPress={save} loading={saving} disabled={saving || !title.trim()} />
            <Btn label="Cancel" variant="secondary" onPress={onClose} disabled={saving} />
          </View>
        </View>
      </View>
    </Modal>
  )
}
