import { useState } from 'react'
import { View, TextInput } from 'react-native'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { fmtLocalDate } from '../../lib/format'
import { SchedulePicker, type Schedule } from '../ui/SchedulePicker'
import { CalendarPicker } from '../CalendarPicker'
import { ACTIVITIES, ACTIVITY_GROUPS, type ActivityPreset } from '../../lib/clinicalCatalog'
import type { NewCarePlanTask } from '../../lib/api'
import { Card, CardLabel, Hair, Chip, Field, Btn, IconBtn, InlineSelect, Sheet } from '../q'
import { PickSheet, PickTrigger } from './PickSheet'
import {
  DURATION_UNITS, blankTask, filledTasks,
  type Duration, type DurationUnit, type TaskDraft, type CarePlanDraft, type DraftTaskPayload,
} from '../../lib/carePlanDraft'

/**
 * The care plan a doctor writes, as fields rather than as a screen.
 *
 * Extracted so the consultation plan can hold the care plan inside it instead
 * of sending the doctor to a second screen for it. A consultation ends in one
 * decision -- what happens next -- and splitting that decision across two
 * destinations meant the care plan was the half that got skipped: it was behind
 * a row the doctor only saw if they scrolled past the drugs.
 *
 * It owns its own draft state and hands back a payload. The screens around it
 * decide when to send and what to say afterwards, because "Start plan" on its
 * own screen and "Send to patient" at the end of a consultation plan are not
 * the same promise to the patient.
 */

// The draft, its duration arithmetic and its checks live in lib/carePlanDraft
// so they are testable without a native-module shim -- see that file's header.
// Re-exported here so a screen rendering these fields imports one module.
export type {
  DurationUnit, Duration, DraftCadence, TaskDraft, CarePlanDraft, DraftTaskPayload,
} from '../../lib/carePlanDraft'
export {
  DURATION_UNITS, endsOnFor, durationText, blankTask, emptyDraft,
  filledTasks, toCreateTasks, draftProblem,
} from '../../lib/carePlanDraft'

/**
 * The local draft shapes, checked against the two contracts they have to
 * satisfy. lib/carePlanDraft cannot import either -- SchedulePicker reaches
 * ThemeContext and api.ts reaches the Supabase client -- so the agreement is
 * asserted here, where both are already in scope. Either drifting is a compile
 * error rather than a payload the server quietly drops.
 */
type _TaskDraftIsASchedule = TaskDraft extends Schedule ? true : never
type _PayloadIsACreateTask = DraftTaskPayload extends NewCarePlanTask ? true : never
const _contracts: [_TaskDraftIsASchedule, _PayloadIsACreateTask] = [true, true]
void _contracts

// ── the fields ────────────────────────────────────────────────────────────────

export function CarePlanFields({ value, onChange, compact }: {
  value: CarePlanDraft
  onChange: (next: CarePlanDraft) => void
  /**
   * Drops the plan name and condition fields and the outer cards, for use as a
   * section inside the consultation plan -- where the plan is already named by
   * the diagnosis above it and another card would nest inside one.
   */
  compact?: boolean
}) {
  const { theme: t } = useTheme()
  const [picking, setPicking] = useState(false)
  const [dating, setDating] = useState<string | null>(null)

  const patch = (p: Partial<CarePlanDraft>) => onChange({ ...value, ...p })
  const setTask = (id: string, p: Partial<TaskDraft>) =>
    patch({ tasks: value.tasks.map(x => (x.id === id ? { ...x, ...p } : x)) })

  function addTask(text = '') {
    // Fill the first blank row rather than stacking another empty one under it.
    const blank = value.tasks.find(x => !x.title.trim())
    if (blank && text) { setTask(blank.id, { title: text }); return }
    patch({ tasks: [...value.tasks, blankTask(text)] })
  }

  const filled = filledTasks(value)

  const body = (
    <>
      {!compact && (
        <View style={{ padding: 14, gap: 14 }}>
          <Field label="Plan name" value={value.title} onChangeText={v => patch({ title: v })}
            placeholder="e.g. Blood pressure control" />
          <Field label="Condition (optional)" value={value.condition} onChangeText={v => patch({ condition: v })}
            placeholder="e.g. Hypertension" />
          <DurationRow value={value.duration} onChange={d => patch({ duration: d })} />
        </View>
      )}
      {compact && (
        <View style={{ paddingHorizontal: 14, paddingTop: 14, gap: 14 }}>
          <Field label="Plan name" value={value.title} onChangeText={v => patch({ title: v })}
            placeholder="e.g. Blood pressure control" />
          <DurationRow value={value.duration} onChange={d => patch({ duration: d })} />
        </View>
      )}

      <View style={{ paddingHorizontal: 14, paddingTop: 16, paddingBottom: 4, flexDirection: 'row', alignItems: 'center' }}>
        <CardLabel style={{ flex: 1 }}>Activities{filled.length ? ` · ${filled.length}` : ''}</CardLabel>
      </View>

      {value.tasks.map((x, i) => (
        <View key={x.id}>
          {i > 0 && <Hair />}
          <View style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                value={x.title}
                onChangeText={v => setTask(x.id, { title: v })}
                placeholder={`Activity ${i + 1}`}
                placeholderTextColor={t.q.ink60}
                accessibilityLabel={`Activity ${i + 1}`}
                style={{
                  flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.q.line,
                  backgroundColor: t.q.field, paddingHorizontal: 12, fontSize: 15, color: t.q.ink,
                }} />
              {value.tasks.length > 1 && (
                <IconBtn name="close" label={`Remove activity ${i + 1}`}
                  onPress={() => patch({ tasks: value.tasks.filter(y => y.id !== x.id) })} />
              )}
            </View>

            {/* How often, not when. The patient sets the clock times -- and the
                weekday or day of the month -- in their own app: a doctor cannot
                know when this person eats or sleeps, and a reminder at the wrong
                hour gets dismissed until it is ignored altogether. */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label="Repeating" on={x.cadence !== 'once'}
                onPress={() => { haptics.tap(); setTask(x.id, { cadence: 'daily' }) }} />
              <Chip label="Once, on a date" on={x.cadence === 'once'}
                onPress={() => { haptics.tap(); setTask(x.id, { cadence: 'once', timesPerPeriod: 1, durationWeeks: null }) }} />
            </View>

            {x.cadence !== 'once' && (
              <SchedulePicker compact value={x} onChange={next => setTask(x.id, next)} />
            )}

            {x.cadence === 'once' && (
              // A date is picked, not typed. Typing YYYY-MM-DD into a phone
              // keyboard is how a plan ends up due in 2025.
              <DateRow value={x.dueOn} onPress={() => setDating(x.id)} />
            )}
          </View>
        </View>
      ))}

      <Hair />
      <View style={{ padding: 14, gap: 10 }}>
        <PickTrigger label="Choose from common activities" onPress={() => setPicking(true)} />
        <Btn label="Add a blank activity" variant="secondary" icon="add" onPress={() => addTask()} />
      </View>

      <Hair inset={0} />
      <View style={{ padding: 14, gap: 6 }}>
        <CardLabel>Notes for the patient (optional)</CardLabel>
        <TextInput
          value={value.notes} onChangeText={v => patch({ notes: v })} multiline textAlignVertical="top"
          placeholder="Anything they should know alongside the activities"
          placeholderTextColor={t.q.ink60}
          accessibilityLabel="Notes for the patient"
          style={{
            minHeight: 88, borderRadius: 14, borderWidth: 1, borderColor: t.q.line,
            backgroundColor: t.q.field, padding: 12, fontSize: 14, lineHeight: 20, color: t.q.ink,
          }} />
      </View>
    </>
  )

  const dated = dating ? value.tasks.find(x => x.id === dating) : null

  return (
    <>
      <Card>{body}</Card>

      {picking && (
        <PickSheet<ActivityPreset>
          title="Common activities"
          sub="Picked activities are editable, and you can add your own"
          placeholder="Search an activity…"
          items={ACTIVITIES}
          groups={ACTIVITY_GROUPS}
          groupOf={a => a.group}
          onPick={a => addTask(a.label)}
          onClose={() => setPicking(false)} />
      )}

      {!!dated && (
        <Sheet title="When is it due?" sub={dated.title.trim() || null} onClose={() => setDating(null)}>
          <View style={{ padding: 14, gap: 14 }}>
            <CalendarPicker
              value={dated.dueOn || null}
              onChange={d => setTask(dated.id, { dueOn: d })}
              minDate={fmtLocalDate(new Date())}
              theme={t} />
            <Btn grow label="Use this date" disabled={!dated.dueOn} onPress={() => setDating(null)} />
          </View>
        </Sheet>
      )}
    </>
  )
}

/** The number box and its unit: "30" + "days". */
function DurationRow({ value, onChange }: { value: Duration; onChange: (d: Duration) => void }) {
  const { theme: t } = useTheme()
  const ongoing = value.unit === 'ongoing'
  return (
    <View style={{ gap: 6 }}>
      <CardLabel>Runs for</CardLabel>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        {!ongoing && (
          <View style={{ width: 86 }}>
            <TextInput
              value={value.count}
              onChangeText={v => onChange({ ...value, count: v.replace(/[^0-9]/g, '').slice(0, 3) })}
              keyboardType="number-pad"
              placeholder="30"
              placeholderTextColor={t.q.ink60}
              accessibilityLabel="How long the plan runs for"
              style={{
                minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: t.q.line,
                backgroundColor: t.q.field, paddingHorizontal: 14,
                fontSize: 16, fontWeight: '700', color: t.q.ink,
              }} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <InlineSelect<DurationUnit>
            value={value.unit}
            options={DURATION_UNITS}
            title="How long does the plan run?"
            onChange={unit => { haptics.tap(); onChange({ ...value, unit }) }} />
        </View>
      </View>
      {ongoing && (
        <Text style={{ fontSize: 12, color: t.q.ink60 }}>
          No end date. The patient keeps the plan until someone closes it.
        </Text>
      )}
    </View>
  )
}

function DateRow({ value, onPress }: { value: string; onPress: () => void }) {
  const { theme: t } = useTheme()
  return (
    <Btn
      label={value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'Pick a date'}
      icon="calendar-outline"
      variant="secondary"
      onPress={onPress}
      style={{ borderColor: value ? t.q.line : t.q.amber }} />
  )
}
