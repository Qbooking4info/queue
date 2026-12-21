/**
 * Recording something against a care plan: a dose taken, or a number measured.
 *
 * Opened straight off a plan, because that is the question a patient has when
 * they tap one. Before this, tapping a plan showed the plan -- its tasks, its
 * progress, its reminder times -- and recording anything meant finding the
 * right task row and the right tick. A plan is mostly read once and acted on
 * daily, so the daily action comes first.
 *
 * Two decisions worth keeping:
 *
 *   * When, not just what. The time defaults to now because that is usually
 *     right, but it is editable, and the date with it. Somebody ticking off
 *     this morning's dose at bedtime, or entering a blood pressure they wrote
 *     on paper yesterday, is recording something true about a different moment.
 *     Stamping it `now` would turn the adherence chart into a record of when
 *     they opened the app.
 *   * Measuring is offered only when it can be stored. `patient_readings`
 *     arrives with migration 20261129000001; until then the number half says
 *     so plainly rather than taking a reading and losing it.
 */
import { useState, useMemo } from 'react'
import { View, ScrollView } from 'react-native'
import { Text } from '../ui/Typography'
import { Sheet, Row, Hair, CardLabel, Btn, Notice, Chip, Mono } from '../q'
import { CalendarPicker } from '../CalendarPicker'
import { TimePicker, prettyTime } from '../booking/TimePicker'
import { ReadingEntry, emptyReading, type ReadingValue } from './ReadingEntry'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { todayLocalDate } from '../../lib/format'
import { keepOccurrence } from '../../lib/carePlanDue'
import type { MeasureKind } from '../../lib/readings'

export interface RecordableTask {
  id: string
  title: string
  /** Set when the task asks for a number rather than only a tick. */
  measure?: MeasureKind | null
}

export interface RecordTaskSheetProps {
  patientId: string
  planId: string
  planTitle: string
  tasks: RecordableTask[]
  /** False until `patient_readings` exists. Hides the number half honestly. */
  canRecordReadings: boolean
  onClose: () => void
  /** Fired after something was saved, so the plan behind can refresh. */
  onRecorded: () => void
}

type Step = 'pick' | 'detail' | 'when'

/** A local date + time as the Date the log and the reading are stamped with. */
function combine(dateISO: string, hhmm: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number)
  const [hh, mm] = hhmm.split(':').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0)
}

function nowHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** "Today", "Yesterday", or a named day -- how a date gets said, not an ISO string. */
function prettyDay(iso: string): string {
  if (iso === todayLocalDate()) return 'Today'
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`
  if (iso === y) return 'Yesterday'
  const [yy, mm, dd] = iso.split('-').map(Number)
  return new Date(yy, (mm ?? 1) - 1, dd ?? 1)
    .toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

export function RecordTaskSheet({
  patientId, planId, planTitle, tasks, canRecordReadings, onClose, onRecorded,
}: RecordTaskSheetProps) {
  const { theme: t } = useTheme()

  const [step, setStep] = useState<Step>('pick')
  const [task, setTask] = useState<RecordableTask | null>(null)
  const [date, setDate] = useState(todayLocalDate())
  const [time, setTime] = useState(nowHHMM())
  const [reading, setReading] = useState<ReadingValue | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isNow = date === todayLocalDate() && time === nowHHMM()
  const wantsNumber = !!task?.measure && canRecordReadings

  const whenLabel = useMemo(
    () => `${prettyDay(date)} at ${prettyTime(time)}`,
    [date, time],
  )

  async function save() {
    if (!task) return
    setBusy(true)
    setError(null)
    const at = combine(date, time)
    const message = await keepOccurrence({
      patientId,
      planId,
      taskId: task.id,
      // Slot 0: these are "I did this" records rather than a tick against one
      // of several scheduled times. A patient recording from here has not said
      // which reminder it answers, and guessing would mark the wrong one kept.
      slot: 0,
      measure: wantsNumber ? task.measure : null,
      value: wantsNumber ? reading?.value ?? undefined : undefined,
      value2: wantsNumber ? reading?.value2 ?? null : undefined,
      unit: wantsNumber ? reading?.unit : undefined,
      note: note.trim() || null,
      doneOn: date,
      doneAt: at,
    })
    setBusy(false)

    if (message) { setError(message); return }
    haptics.success()
    onRecorded()
    onClose()
  }

  // ── When ─────────────────────────────────────────────────────────────────
  if (step === 'when') {
    return (
      <Sheet
        title="When was this?"
        sub="Defaults to now — change it if you are catching up"
        onClose={() => setStep('detail')}
      >
        <ScrollView style={{ maxHeight: 460 }}>
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Now" on={isNow} onPress={() => { setDate(todayLocalDate()); setTime(nowHHMM()) }} />
              <Chip
                label="Earlier today"
                on={date === todayLocalDate() && !isNow}
                onPress={() => setDate(todayLocalDate())}
              />
            </View>

            <TimePicker
              value={time}
              onChange={v => setTime(v ?? nowHHMM())}
              allowEarliest={false}
              label="Time"
              fromHour={0}
              toHour={24}
              stepMinutes={30}
            />

            <CardLabel>Date</CardLabel>
            {/* No maxDate of today: a plan can legitimately be caught up on,
                but a future tick is a claim about something that has not
                happened, so the calendar simply does not offer one. */}
            <CalendarPicker
              value={date}
              onChange={setDate}
              minDate="2000-01-01"
              maxDate={todayLocalDate()}
              theme={t}
            />

            <Btn grow label={`Use ${whenLabel.toLowerCase()}`} onPress={() => setStep('detail')} />
          </View>
        </ScrollView>
      </Sheet>
    )
  }

  // ── What was recorded ────────────────────────────────────────────────────
  if (step === 'detail' && task) {
    return (
      <Sheet title={task.title} sub={planTitle} onClose={() => setStep('pick')}>
        <View style={{ gap: 14 }}>
          <Row
            icon="time-outline"
            title="When"
            right={<Text style={{ fontSize: 14, fontWeight: '700', color: t.q.ink }}>{whenLabel}</Text>}
            chevron
            onPress={() => setStep('when')}
          />
          <Hair />

          {!!task.measure && !canRecordReadings && (
            <Notice tone="amber" icon="information-circle-outline">
              Saving the number itself is not switched on yet, so this records that you did it
              but not what you measured.
            </Notice>
          )}

          {wantsNumber && !!reading && (
            <ReadingEntry
              kind={task.measure as MeasureKind}
              value={reading}
              onChange={setReading}
            />
          )}

          {!!error && <Notice tone="red" icon="alert-circle-outline">{error}</Notice>}

          <Btn
            grow
            label={wantsNumber ? 'Save this reading' : 'Mark as done'}
            icon="checkmark"
            loading={busy}
            onPress={save}
          />
        </View>
      </Sheet>
    )
  }

  // ── Which task ───────────────────────────────────────────────────────────
  return (
    <Sheet title="Record something" sub={planTitle} onClose={onClose}>
      <ScrollView style={{ maxHeight: 420 }}>
        {tasks.length === 0 ? (
          <View style={{ padding: 14 }}>
            <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60 }}>
              This plan has no tasks on it yet.
            </Text>
          </View>
        ) : tasks.map((task_, i) => {
          const asksForNumber = !!task_.measure
          return (
            <View key={task_.id}>
              {i > 0 && <Hair />}
              <Row
                icon={asksForNumber ? 'analytics-outline' : 'checkmark-circle-outline'}
                iconTone={asksForNumber ? 'blue' : 'teal'}
                title={task_.title}
                sub={asksForNumber
                  ? (canRecordReadings ? 'Enter a reading' : 'Mark as done')
                  : 'Mark as done'}
                chevron
                onPress={() => {
                  // The moment is taken when they choose, not when the sheet
                  // opened -- a sheet left open for ten minutes should not
                  // stamp a dose ten minutes early.
                  setDate(todayLocalDate())
                  setTime(nowHHMM())
                  // Seeded here, not at mount: emptyReading needs the measure
                  // kind to pick the right default unit, and that is only known
                  // once a task has been chosen.
                  setReading(task_.measure ? emptyReading(task_.measure) : null)
                  setNote('')
                  setError(null)
                  setTask(task_)
                  setStep('detail')
                }}
              />
            </View>
          )
        })}
      </ScrollView>
      <View style={{ padding: 14, paddingTop: 10 }}>
        <Mono size={11.5} color={t.q.ink60}>Time defaults to now, and can be changed</Mono>
      </View>
    </Sheet>
  )
}
