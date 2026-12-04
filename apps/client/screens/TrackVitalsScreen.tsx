/**
 * The patient's own vitals: what they track, what it last read, and entering
 * the next one.
 *
 * Why a screen of its own rather than more of Care plans. A care plan is
 * something a clinician set and the patient follows; tracking your own blood
 * pressure is something you decide to do, often with no plan at all. Burying it
 * inside Care plans meant a patient with no prescribed plan had nowhere to put
 * a reading, and a patient with one had to know that "task" and "vital" were
 * the same idea. They are the same idea underneath -- a tracked vital IS a care
 * plan task with a measure, which is how the reminders and the alarm come for
 * free -- but that is an implementation detail and this screen does not say it.
 *
 * The shape follows what somebody does here, in order of how often:
 *
 *   1. Enter a value for something already tracked. Daily, one tap from the top.
 *   2. See whether the last one was in range. Weekly.
 *   3. Start tracking something new, or change when it asks. Once.
 */
import { useCallback, useState } from 'react'
import { View, ActivityIndicator } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, Hair, SectionHead, Row, Btn, Empty, Sheet, Notice,
  Chip, CardLabel, Mono, BottomBar, type PillTone,
} from '@queue/shared/components/q'
import { ReadingEntry, emptyReading, type ReadingValue } from '@queue/shared/components/care'
import { CalendarPicker } from '@queue/shared/components/CalendarPicker'
import { TimePicker, prettyTime } from '@queue/shared/components/booking/TimePicker'
import {
  MEASURES, MEASURE_KINDS, getLatestReadings, saveReading, formatReading, bandOf,
  type MeasureKind, type Reading,
} from '@queue/shared/lib/readings'
import {
  listTrackedVitals, trackVital, untrackVital, vitalsAvailable,
  type TrackedVital,
} from '@queue/shared/lib/vitals'
import { defaultTimes, type CarePlanPeriod } from '@queue/shared/lib/carePlanReminders'
import { todayLocalDate } from '@queue/shared/lib/format'

interface Props { navigation: any }

/** How often, in the words a patient would use. */
const FREQUENCIES: { key: CarePlanPeriod; per: number; label: string; hint: string }[] = [
  { key: 'daily', per: 1, label: 'Once a day', hint: 'Most people start here' },
  { key: 'daily', per: 2, label: 'Twice a day', hint: 'Morning and evening' },
  { key: 'daily', per: 3, label: 'Three times a day', hint: '' },
  { key: 'weekly', per: 1, label: 'Once a week', hint: 'Good for weight' },
  { key: 'monthly', per: 1, label: 'Once a month', hint: '' },
]

function nowHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function TrackVitalsScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { user } = useAuth()
  const patientId = user?.id ?? ''

  const [available, setAvailable] = useState<boolean | null>(null)
  const [tracked, setTracked] = useState<TrackedVital[] | null>(null)
  const [latest, setLatest] = useState<Partial<Record<MeasureKind, Reading>>>({})

  const [adding, setAdding] = useState(false)
  const [entering, setEntering] = useState<TrackedVital | null>(null)

  const load = useCallback(async () => {
    const ok = await vitalsAvailable()
    setAvailable(ok)
    if (!ok) { setTracked([]); return }
    const [list, readings] = await Promise.all([
      listTrackedVitals(),
      patientId ? getLatestReadings(patientId) : Promise.resolve({}),
    ])
    setTracked(list)
    setLatest(readings as Partial<Record<MeasureKind, Reading>>)
  }, [patientId])

  useFocusEffect(useCallback(() => { load() }, [load]))

  const untracked = MEASURE_KINDS.filter(k => !(tracked ?? []).some(v => v.measure === k))

  return (
    <Screen>
      <AppBar title="My vitals" onBack={() => navigation.goBack()} />
      <Body>
        <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
          <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60 }}>
            Numbers you measure at home. Queue reminds you when it is time, and keeps the
            trend so your clinic can read it.
          </Text>
        </View>

        {available === false && (
          <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
            {/* Said once, plainly, instead of letting every Save fail with a
                database error. */}
            <Notice tone="amber" icon="construct-outline">
              Vitals tracking is not switched on for this account yet. Nothing you enter here
              would be saved, so it is switched off rather than losing your readings.
            </Notice>
          </View>
        )}

        {tracked == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
        ) : tracked.length === 0 ? (
          <Card>
            <Empty
              icon="pulse-outline"
              title="Nothing tracked yet"
              body="Pick a vital — blood pressure, blood sugar, weight — and Queue will remind you to take it and keep every reading together."
              action={available === false ? undefined : 'Track something'}
              onAction={() => setAdding(true)}
            />
          </Card>
        ) : (
          <>
            <SectionHead title="What you track" calm />
            <Card>
              {tracked.map((v, i) => {
                const last = latest[v.measure]
                // `bandOf` answers with a word, not a colour. Mapped here so
                // the icon carries the same meaning the reading screens give
                // it -- a raised number should look raised in the list too,
                // not just when you open it.
                const band = last ? bandOf(last) : null
                const tone: PillTone = band === 'high' ? 'red'
                  : band === 'raised' ? 'amber'
                  : band === 'low' ? 'blue'
                  : 'green'
                return (
                  <View key={v.taskId}>
                    {i > 0 && <Hair />}
                    <Row
                      icon="pulse-outline"
                      iconTone={last ? tone : 'neutral'}
                      title={v.label}
                      sub={[
                        last ? `Last: ${formatReading(last)}` : 'No reading yet',
                        v.times.length ? `Reminds at ${v.times.map(prettyTime).join(', ')}` : 'No reminder set',
                      ].join(' · ')}
                      right={
                        <Btn
                          small
                          label="Enter"
                          icon="add-outline"
                          onPress={() => { haptics.tap(); setEntering(v) }}
                        />
                      }
                      onPress={() => { haptics.tap(); setEntering(v) }}
                    />
                  </View>
                )
              })}
            </Card>
          </>
        )}
      </Body>

      {available !== false && (
        <BottomBar>
          <Btn
            grow
            label="Track something new"
            icon="add-circle-outline"
            variant={tracked?.length ? 'secondary' : 'primary'}
            disabled={untracked.length === 0}
            onPress={() => { haptics.tap(); setAdding(true) }}
          />
        </BottomBar>
      )}

      {adding && (
        <AddVitalSheet
          choices={untracked}
          onClose={() => setAdding(false)}
          onAdded={async () => { setAdding(false); await load() }}
        />
      )}

      {!!entering && (
        <EnterValueSheet
          vital={entering}
          patientId={patientId}
          onClose={() => setEntering(null)}
          onSaved={async () => { setEntering(null); haptics.success(); await load() }}
          onUntrack={async () => {
            await untrackVital(entering.taskId)
            setEntering(null)
            await load()
          }}
        />
      )}
    </Screen>
  )
}

/**
 * Choosing a vital and how often. Two questions, in that order, because the
 * second only makes sense once the first is answered -- "once a week" means
 * something different for weight than for blood sugar.
 */
function AddVitalSheet({ choices, onClose, onAdded }: {
  choices: MeasureKind[]
  onClose: () => void
  onAdded: () => void
}) {
  const { theme: t } = useTheme()
  const [kind, setKind] = useState<MeasureKind | null>(null)
  const [freq, setFreq] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!kind) return
    setBusy(true); setError(null)
    const f = FREQUENCIES[freq]
    const message = await trackVital({
      measure: kind,
      cadence: f.key,
      timesPerPeriod: f.per,
    })
    setBusy(false)
    if (message) { setError(message); return }
    haptics.success()
    onAdded()
  }

  if (!kind) {
    return (
      <Sheet title="Track a vital" sub="What do you want to keep an eye on?" onClose={onClose}>
        <View>
          {choices.length === 0 ? (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 13, color: t.q.ink60 }}>
                You are already tracking everything Queue can record.
              </Text>
            </View>
          ) : choices.map((k, i) => (
            <View key={k}>
              {i > 0 && <Hair />}
              <Row
                icon="pulse-outline"
                title={MEASURES[k].label}
                sub={MEASURES[k].units.join(' or ')}
                chevron
                onPress={() => setKind(k)}
              />
            </View>
          ))}
        </View>
      </Sheet>
    )
  }

  const times = defaultTimes(FREQUENCIES[freq].per)

  return (
    <Sheet
      title={`How often: ${MEASURES[kind].label.toLowerCase()}`}
      sub="You can change this later"
      onClose={() => setKind(null)}
    >
      <View style={{ gap: 14 }}>
        <View style={{ gap: 8 }}>
          {FREQUENCIES.map((f, i) => (
            <Chip
              key={`${f.key}-${f.per}`}
              label={f.hint ? `${f.label} · ${f.hint}` : f.label}
              on={freq === i}
              onPress={() => setFreq(i)}
            />
          ))}
        </View>

        {/* Shown before saving, because "once a day" without saying WHEN is the
            difference between a reminder that fits a routine and one that
            arrives at a useless moment. Editable per vital afterwards. */}
        <View style={{ gap: 6 }}>
          <CardLabel>It will remind you at</CardLabel>
          <Mono size={13} weight="700" color={t.q.ink}>
            {times.map(prettyTime).join(' · ')}
          </Mono>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            The alarm sounds and wakes the screen, and asks you to enter the number once you
            have it.
          </Text>
        </View>

        {!!error && <Notice tone="red" icon="alert-circle-outline">{error}</Notice>}

        <Btn grow label="Start tracking" icon="checkmark" loading={busy} onPress={save} />
      </View>
    </Sheet>
  )
}

/**
 * Entering a value. The number, and when it was taken.
 *
 * Time defaults to now and is editable for the same reason it is everywhere
 * else in the app: a reading written on paper this morning and typed in tonight
 * belongs to the morning, and filing it under "now" puts the wrong number
 * against the wrong part of the day on the trend a clinician reads.
 */
function EnterValueSheet({ vital, patientId, onClose, onSaved, onUntrack }: {
  vital: TrackedVital
  patientId: string
  onClose: () => void
  onSaved: () => void
  onUntrack: () => void
}) {
  const { theme: t } = useTheme()
  const m = MEASURES[vital.measure]

  const [value, setValue] = useState<ReadingValue>(emptyReading(vital.measure))
  const [date, setDate] = useState(todayLocalDate())
  const [time, setTime] = useState(nowHHMM())
  const [whenOpen, setWhenOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ready = value.value != null && (m.fields.length < 2 || value.value2 != null)

  async function save() {
    setBusy(true); setError(null)
    const [y, mo, d] = date.split('-').map(Number)
    const [hh, mi] = time.split(':').map(Number)
    const res = await saveReading(patientId, {
      kind: vital.measure,
      value: value.value as number,
      value2: value.value2,
      unit: value.unit,
      takenAt: new Date(y, (mo ?? 1) - 1, d ?? 1, hh ?? 0, mi ?? 0),
      taskId: vital.taskId,
    })
    setBusy(false)
    if ('error' in res) { setError(res.error); return }
    onSaved()
  }

  if (whenOpen) {
    return (
      <Sheet title="When was it taken?" sub={vital.label} onClose={() => setWhenOpen(false)}>
        <View style={{ gap: 14 }}>
          <TimePicker
            value={time}
            onChange={v => setTime(v ?? time)}
            allowEarliest={false}
            label="Time"
            fromHour={0}
            toHour={24}
            stepMinutes={30}
          />
          <CalendarPicker
            value={date}
            onChange={setDate}
            minDate="2000-01-01"
            maxDate={todayLocalDate()}
            theme={t}
          />
          <Btn grow label="Use this time" onPress={() => setWhenOpen(false)} />
        </View>
      </Sheet>
    )
  }

  const whenLabel = `${date === todayLocalDate() ? 'Today' : date} at ${prettyTime(time)}`

  return (
    <Sheet title={vital.label} sub={m.label} onClose={onClose}>
      <View style={{ gap: 14 }}>
        <ReadingEntry
          kind={vital.measure}
          value={value}
          onChange={setValue}
          autoFocus
          onSubmit={ready ? save : undefined}
        />

        <Row
          icon="time-outline"
          title="Taken"
          right={<Text style={{ fontSize: 14, fontWeight: '700', color: t.q.ink }}>{whenLabel}</Text>}
          chevron
          onPress={() => setWhenOpen(true)}
        />

        {!!error && <Notice tone="red" icon="alert-circle-outline">{error}</Notice>}

        <Btn grow label="Save reading" icon="checkmark" loading={busy} disabled={!ready} onPress={save} />

        <View style={{ flexDirection: 'row', justifyContent: 'center', paddingTop: 2 }}>
          <Btn
            label={`Stop tracking ${vital.label.toLowerCase()}`}
            variant="ghost"
            onPress={onUntrack}
          />
        </View>
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60, textAlign: 'center' }}>
          Readings you have already taken are kept if you stop.
        </Text>
      </View>
    </Sheet>
  )
}
