/**
 * The floating prompt: what the app asks for, on top of whatever screen the
 * patient is already on.
 *
 * Why this exists rather than another notification. A care plan that only
 * reminds you from the notification shade is one you interact with by unlocking
 * the phone, finding the app, finding the plan, finding the task, and ticking
 * it -- five steps for a thing that takes one, which is why adherence features
 * built that way go unused. This card sits over the home screen with the tick,
 * and the number field where the task asks for one, directly on it.
 *
 * The rules it follows, each of which is the difference between a prompt and a
 * nuisance:
 *
 *  - One card at a time, with the count. Three stacked cards is a wall and gets
 *    dismissed as a block.
 *  - "Later" is always offered and always works, and a prompt put off is gone
 *    for the rest of the day, not for ninety seconds. A dismissal the app
 *    overrides is the thing that teaches people to uninstall.
 *  - Dismissals survive a restart, keyed per occurrence and per day, so
 *    reopening the app does not resurrect what was just waved away.
 *  - Nothing here animates in under the patient's finger. It appears on a
 *    screen they are already looking at, which is startling enough.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Pressable, ActivityIndicator } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { todayLocalDate } from '../../lib/format'
import { MEASURES } from '../../lib/readings'
import { INTENT_COPY, recordIntent, type AttendanceIntent } from '../../lib/appointmentIntent'
import { keepOccurrence, type Prompt, type TaskPrompt, type AppointmentPrompt } from '../../lib/carePlanDue'
import { ReadingEntry, emptyReading, type ReadingValue } from './ReadingEntry'

const DISMISS_KEY = 'queue:prompts:dismissed:v1'

/** Read the set of prompt ids put off today. Stale days are dropped on read. */
async function readDismissed(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(DISMISS_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as { day: string; ids: string[] }
    // Keyed by day as well as id, so yesterday's dismissals do not silence
    // today's doses. The stored day is compared rather than the id's own date
    // suffix, because an appointment prompt's id has no date in it.
    return parsed.day === todayLocalDate() ? new Set(parsed.ids) : new Set()
  } catch {
    return new Set()
  }
}

async function writeDismissed(ids: Set<string>) {
  try {
    await AsyncStorage.setItem(DISMISS_KEY, JSON.stringify({ day: todayLocalDate(), ids: [...ids] }))
  } catch { /* a dismissal that fails to persist is a prompt that comes back; survivable */ }
}

interface Props {
  prompts: Prompt[]
  /**
   * The signed-in patient, used only for an appointment prompt. A TASK prompt
   * carries its own patientId, because a caretaker sees their dependent's plans
   * here too and the tick belongs in the dependent's record, not in whoever's
   * hand the phone is.
   */
  patientId: string
  /** Called after anything is recorded, so the host can refresh its own figures. */
  onChanged?: () => void
  /** Open the full plan, for a patient who wants more than this card offers. */
  onOpenPlan?: (planId: string) => void
  onOpenAppointment?: (appointmentId: string) => void
  /** Extra bottom offset, so the card clears a tab bar. */
  bottomInset?: number
}

export function FloatingPrompts({
  prompts, patientId, onChanged, onOpenPlan, onOpenAppointment, bottomInset = 0,
}: Props) {
  const { theme: t } = useTheme()
  const [dismissed, setDismissed] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [reading, setReading] = useState<ReadingValue | null>(null)
  const [intentNote, setIntentNote] = useState<AttendanceIntent | null>(null)

  useEffect(() => { readDismissed().then(setDismissed) }, [])

  const live = useMemo(
    () => (dismissed ? prompts.filter(p => !dismissed.has(p.id)) : []),
    [prompts, dismissed],
  )
  const current = live[0]

  // Reset the per-card state whenever the card changes, or the number typed for
  // one dose would be sitting in the field for the next.
  useEffect(() => {
    setExpanded(false)
    setError(null)
    setIntentNote(null)
    setReading(current && current.kind === 'task' && current.measure ? emptyReading(current.measure) : null)
  }, [current?.id])

  const dismiss = useCallback(async (id: string) => {
    haptics.tap()
    const next = new Set(dismissed ?? [])
    next.add(id)
    setDismissed(next)
    await writeDismissed(next)
  }, [dismissed])

  // Nothing to show, or the dismissal set has not loaded yet. Rendering nothing
  // during that first tick is deliberate: a card that appears and vanishes
  // because its dismissal arrived late is worse than one that appears 50ms late.
  if (!dismissed || !current) return null

  const tick = async (p: TaskPrompt) => {
    if (p.measure && !expanded) {
      // A task that wants a number cannot be completed by one tap, so the tap
      // opens the field rather than silently doing nothing.
      setExpanded(true)
      return
    }
    setBusy(true)
    setError(null)
    const err = await keepOccurrence({
      // The plan's own patient, never the viewer: see the note on Props.
      patientId: p.patientId,
      planId: p.planId,
      taskId: p.taskId,
      slot: p.slot,
      measure: p.measure,
      value: reading?.value ?? undefined,
      value2: reading?.value2 ?? null,
      unit: reading?.unit,
    })
    setBusy(false)
    if (err) { setError(err); return }
    haptics.success()
    // Not added to the dismissal set: it is gone because it is done, and the
    // next refresh will not produce it. Marking it dismissed as well would
    // hide it if the patient unticked it.
    onChanged?.()
  }

  const answer = async (p: AppointmentPrompt, intent: AttendanceIntent) => {
    setBusy(true)
    setError(null)
    const err = await recordIntent(p.appointmentId, intent)
    setBusy(false)
    if (err) { setError(err); return }
    haptics.success()
    onChanged?.()
  }

  return (
    <View
      // Anchored to the bottom and above everything else on the screen. Not a
      // Modal: a modal would steal focus from a screen the patient may be in
      // the middle of reading, and cannot be scrolled past.
      style={{
        position: 'absolute', left: 12, right: 12, bottom: 12 + bottomInset,
        backgroundColor: t.q.elev,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: t.isDark ? t.q.line : 'transparent',
        padding: 14,
        // The one shadow in the app that is doing real work: it is what says
        // this card is above the page rather than part of it.
        shadowColor: '#0B1114',
        shadowOpacity: t.isDark ? 0.5 : 0.16,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 6 },
        elevation: 10,
      }}
      accessibilityViewIsModal={false}
    >
      {/* Header: what kind of prompt, how many are waiting, and the way out. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Ionicons
          name={current.kind === 'appointment'
            ? 'calendar-outline'
            : (current.measure ? MEASURES[current.measure].icon : 'checkmark-circle-outline') as never}
          size={16}
          color={current.kind === 'appointment' ? t.q.amber : t.q.primary}
        />
        <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: t.q.ink60 }}>
          {current.kind === 'appointment' ? 'Appointment' : current.clinical ? 'Care plan' : 'Your goal'}
          {live.length > 1 ? `  ·  1 of ${live.length}` : ''}
        </Text>
        <Pressable
          onPress={() => dismiss(current.id)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Put this off until later today"
        >
          <Ionicons name="close" size={18} color={t.q.ink60} />
        </Pressable>
      </View>

      {current.kind === 'task'
        ? <TaskBody
            p={current}
            expanded={expanded}
            reading={reading}
            onReading={setReading}
            busy={busy}
            onTick={() => tick(current)}
            onLater={() => dismiss(current.id)}
            onOpen={onOpenPlan ? () => onOpenPlan(current.planId) : undefined}
          />
        : <AppointmentBody
            p={current}
            busy={busy}
            chosen={intentNote}
            onChoose={setIntentNote}
            onAnswer={intent => answer(current, intent)}
            onLater={() => dismiss(current.id)}
            onOpen={onOpenAppointment ? () => onOpenAppointment(current.appointmentId) : undefined}
          />}

      {error && (
        <Text style={{ fontSize: 12.5, color: t.q.red, marginTop: 10, lineHeight: 17 }}>{error}</Text>
      )}
    </View>
  )
}

function TaskBody({ p, expanded, reading, onReading, busy, onTick, onLater, onOpen }: {
  p: TaskPrompt
  expanded: boolean
  reading: ReadingValue | null
  onReading: (v: ReadingValue) => void
  busy: boolean
  onTick: () => void
  onLater: () => void
  onOpen?: () => void
}) {
  const { theme: t } = useTheme()
  const measure = p.measure ? MEASURES[p.measure] : null
  const ready = !measure || (reading?.value != null && (measure.fields.length < 2 || reading?.value2 != null))

  return (
    <View>
      <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined}>
        <Text style={{ fontSize: 16.5, fontWeight: '700', color: t.q.ink, lineHeight: 22 }}>
          {p.title}
        </Text>
        <Text style={{ fontSize: 12.5, color: t.q.ink60, marginTop: 3 }}>
          {[
            p.at ? (p.overdue ? `Was due ${p.at}` : `Due ${p.at}`) : 'Due today',
            p.slots > 1 ? `dose ${p.slot + 1} of ${p.slots}` : null,
            p.planTitle,
          ].filter(Boolean).join('  ·  ')}
        </Text>
      </Pressable>

      {measure && expanded && (
        <View style={{ marginTop: 14 }}>
          <ReadingEntry
            kind={p.measure!}
            value={reading ?? emptyReading(p.measure!)}
            onChange={onReading}
            autoFocus
            onSubmit={ready ? onTick : undefined}
          />
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <PromptButton
          label={measure ? (expanded ? 'Save' : `Enter ${measure.short}`) : 'Done'}
          icon={measure && !expanded ? 'create-outline' : 'checkmark'}
          primary
          busy={busy}
          disabled={expanded && !ready}
          onPress={onTick}
        />
        <PromptButton label="Later" onPress={onLater} />
      </View>
    </View>
  )
}

function AppointmentBody({ p, busy, chosen, onChoose, onAnswer, onLater, onOpen }: {
  p: AppointmentPrompt
  busy: boolean
  chosen: AttendanceIntent | null
  onChoose: (i: AttendanceIntent | null) => void
  onAnswer: (i: AttendanceIntent) => void
  onLater: () => void
  onOpen?: () => void
}) {
  const { theme: t } = useTheme()

  const when = p.daysAway === 0 ? 'today' : p.daysAway === 1 ? 'tomorrow' : 'in two days'
  const at = p.startTime
    ? p.endTime && p.endTime !== p.startTime
      ? `arrive between ${p.startTime} and ${p.endTime}`
      : `arrive at ${p.startTime}`
    : null

  return (
    <View>
      <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined}>
        <Text style={{ fontSize: 16.5, fontWeight: '700', color: t.q.ink, lineHeight: 22 }}>
          Your appointment is {when}
        </Text>
        <Text style={{ fontSize: 12.5, color: t.q.ink60, marginTop: 3 }}>
          {[p.hospitalName, at].filter(Boolean).join('  ·  ')}
        </Text>
        {/* A patient whose appointment was booked for them by a hospital or a
            doctor was asked this at the time -- possibly weeks ago. Asking again
            two days out is deliberate (what they expected then is not what they
            know now), but asking as though for the first time would read as the
            app having lost their answer. So it says what they said. */}
        {p.previousIntent === 'attending' && (
          <Text style={{ fontSize: 12.5, color: t.q.ink70, marginTop: 8, lineHeight: 18 }}>
            You said you were coming. Still able to make it?
          </Text>
        )}
        {p.previousIntent === 'reschedule' && (
          <Text style={{ fontSize: 12.5, color: t.q.ink70, marginTop: 8, lineHeight: 18 }}>
            You asked to move this one. It is still on the books for {when} — tell us again if
            that has not been sorted out.
          </Text>
        )}
      </Pressable>

      {/* Two answers on the card, and the third behind "Can't come" -- which
          carries a refund consequence and so must not sit one stray tap away
          from "I'll be there". */}
      {chosen !== 'not_attending' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <PromptButton label={INTENT_COPY.attending.label} icon="checkmark" primary busy={busy}
              onPress={() => onAnswer('attending')} />
            <PromptButton label="Move it" icon="calendar-outline" busy={busy}
              onPress={() => onAnswer('reschedule')} />
          </View>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 12, alignItems: 'center' }}>
            <Pressable onPress={() => onChoose('not_attending')} hitSlop={8} accessibilityRole="button">
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: t.q.ink60 }}>I can't come</Text>
            </Pressable>
            <Pressable onPress={onLater} hitSlop={8} accessibilityRole="button">
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: t.q.ink60 }}>Ask me later</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={{ marginTop: 14, gap: 12 }}>
          <View style={{ backgroundColor: t.q.amberBg, borderRadius: 10, padding: 10 }}>
            <Text style={{ fontSize: 12.5, color: t.q.amber, lineHeight: 17 }}>
              {INTENT_COPY.not_attending.detail} If you would rather keep what you paid, choose
              “Move it” instead.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PromptButton label="Confirm I'm not coming" danger busy={busy}
              onPress={() => onAnswer('not_attending')} />
            <PromptButton label="Back" onPress={() => onChoose(null)} />
          </View>
        </View>
      )}
    </View>
  )
}

/**
 * The card's own button.
 *
 * Not the kit's Btn: this one has to work at 40px inside a card that may sit
 * over a keyboard, and the kit's primary is sized for a full-width bottom bar.
 */
function PromptButton({ label, icon, primary, danger, busy, disabled, onPress }: {
  label: string
  icon?: string
  primary?: boolean
  danger?: boolean
  busy?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { theme: t } = useTheme()
  const bg = danger ? t.q.redFill : primary ? t.q.primary : 'transparent'
  const fg = danger || primary ? t.q.onPrimary : t.q.ink
  const off = disabled || busy

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => ({
        flex: 1, height: 42, borderRadius: 12,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
        backgroundColor: bg,
        borderWidth: primary || danger ? 0 : 1,
        borderColor: t.q.line,
        opacity: off ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      accessibilityLabel={label}
    >
      {busy
        ? <ActivityIndicator size="small" color={fg} />
        : (
          <>
            {!!icon && <Ionicons name={icon as never} size={16} color={fg} />}
            <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: fg }}>{label}</Text>
          </>
        )}
    </Pressable>
  )
}
