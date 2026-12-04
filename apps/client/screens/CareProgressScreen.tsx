import { useCallback, useMemo, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, useWindowDimensions, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Btn, Seg, Empty, Sheet,
} from '@queue/shared/components/q'
import { AdherenceChart, AdherenceLegend, ReadingTrend, ReadingEntry, emptyReading, type ReadingValue } from '@queue/shared/components/care'
import { getAdherence, type PlanAdherence } from '@queue/shared/lib/carePlanDue'
import {
  MEASURES, MEASURE_KINDS, getReadingSeries, getLatestReadings, saveReading,
  formatReading, bandOf, unitLabel, type MeasureKind, type Reading,
} from '@queue/shared/lib/readings'
import type { DayPoint } from '@queue/shared/lib/carePlanAdherence'

/**
 * The patient's own record of how they are doing: consistency with the plan,
 * and the readings they have taken.
 *
 * Why this is a screen of its own rather than more of the Care plans screen.
 * Care plans answers "what do I do today" and is the screen somebody opens
 * forty times a month with one hand. This answers "how have I been doing",
 * which is a thing you sit down with, show somebody, and act on. Putting a
 * month of history above a tick box would bury the tick box.
 *
 * The window is the patient's choice and defaults to 30 days. Not 7: a week of
 * adherence is mostly noise -- one bad day is 14% -- and the point of keeping
 * the record is to see past that.
 */

interface Props { navigation: any }

const WINDOWS = [
  { value: '14', label: '2 weeks' },
  { value: '30', label: '30 days' },
  { value: '90', label: '3 months' },
] as const

export function CareProgressScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { user } = useAuth() as any
  const { width } = useWindowDimensions()

  const [days, setDays] = useState<'14' | '30' | '90'>('30')
  const [perPlan, setPerPlan] = useState<PlanAdherence[] | null>(null)
  const [combined, setCombined] = useState<PlanAdherence['series'] | null>(null)
  const [latest, setLatest] = useState<Partial<Record<MeasureKind, Reading>>>({})
  const [series, setSeries] = useState<Reading[]>([])
  const [measure, setMeasure] = useState<MeasureKind | null>(null)
  const [selectedDay, setSelectedDay] = useState<DayPoint | null>(null)
  const [entering, setEntering] = useState<MeasureKind | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    const [adh, lat] = await Promise.all([
      getAdherence(Number(days)),
      user
        ? getLatestReadings(user.id)
        : Promise.resolve({} as Partial<Record<MeasureKind, Reading>>),
    ])
    setPerPlan(adh.perPlan)
    setCombined(adh.combined)
    setLatest(lat)

    // Which measure's chart to show: whichever the patient actually records,
    // preferring the one they have most recently. Defaulting to blood pressure
    // for somebody who only tracks weight would show them an empty chart and a
    // prompt for a device they do not own.
    const recorded = MEASURE_KINDS.filter(k => lat[k])
    const pick = measure && recorded.includes(measure) ? measure : recorded[0] ?? null
    setMeasure(pick)
    setSeries(pick && user ? await getReadingSeries(user.id, pick, Number(days)) : [])
    setRefreshing(false)
  }, [days, user?.id, measure])

  useFocusEffect(useCallback(() => { load() }, [days, user?.id]))

  const pickMeasure = async (k: MeasureKind) => {
    setMeasure(k)
    setSeries(user ? await getReadingSeries(user.id, k, Number(days)) : [])
  }

  const recorded = useMemo(() => MEASURE_KINDS.filter(k => latest[k]), [latest])
  const chartWidth = Math.max(220, width - 40 - 28)

  return (
    <Screen>
      <AppBar
        title="My progress"
        sub="How you have been keeping your plan"
        onBack={() => navigation.goBack()}
        right={
          <Btn small variant="ghost" label="Share" icon="share-outline"
            onPress={() => navigation.navigate('ShareProgress')} />
        }
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 }}>
          <Seg
            options={WINDOWS.map(w => ({ key: w.value, label: w.label }))}
            value={days}
            onChange={v => { setSelectedDay(null); setDays(v as '14' | '30' | '90') }}
          />
        </View>

        {perPlan == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
        ) : perPlan.length === 0 ? (
          <Card>
            <Empty
              icon="stats-chart-outline"
              title="Nothing to chart yet"
              body="Once you have a care plan — from your hospital, or a goal you set yourself — this screen shows how consistently you keep it, day by day."
              action="Go to care plans"
              onAction={() => navigation.navigate('CarePlans')}
            />
          </Card>
        ) : (
          <>
            {/* ── consistency ─────────────────────────────────────────────── */}
            <SectionHead title="Daily consistency" />
            <Card pad>
              {combined && (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
                    <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: -1, color: t.q.ink }}>
                      {combined.pct == null ? '—' : `${combined.pct}%`}
                    </Text>
                    <Text style={{ flex: 1, fontSize: 12.5, color: t.q.ink60, lineHeight: 17 }}>
                      of everything asked for over {WINDOWS.find(w => w.value === days)?.label}
                    </Text>
                  </View>

                  <AdherenceChart
                    series={combined}
                    height={84}
                    maxBars={days === '90' ? 30 : Number(days)}
                    selectedDate={selectedDay?.date ?? null}
                    onSelectDay={d => { haptics.tap(); setSelectedDay(d.date === selectedDay?.date ? null : d) }}
                  />
                  <AdherenceLegend />

                  {/* Tapping a bar states that day in words. A tooltip would be
                      the wrong shape here -- it vanishes, and this is a figure
                      somebody may want to read out to their doctor. */}
                  {selectedDay && (
                    <View style={{ marginTop: 12, backgroundColor: t.q.sel, borderRadius: 10, padding: 11 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: t.q.primary }}>
                        {new Date(`${selectedDay.date}T00:00:00`).toLocaleDateString('en-NG', {
                          weekday: 'long', day: 'numeric', month: 'long',
                        })}
                      </Text>
                      <Text style={{ fontSize: 12.5, color: t.q.ink70, marginTop: 2 }}>
                        {selectedDay.expected === 0
                          ? 'Nothing was scheduled.'
                          : `${selectedDay.done} of ${selectedDay.expected} kept.`}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </Card>

            {/* Per-plan, only when there is more than one. A single plan's chart
                would be identical to the combined one above it. */}
            {perPlan.length > 1 && (
              <>
                <SectionHead title="By plan" />
                <Card>
                  {perPlan.map((p, i) => (
                    <View key={p.plan.id}>
                      {i > 0 && <Hair />}
                      <View style={{ padding: 14, gap: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14.5, fontWeight: '700', color: t.q.ink }}>
                            {p.plan.title}
                          </Text>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: t.q.ink }}>
                            {p.series.pct == null ? '—' : `${p.series.pct}%`}
                          </Text>
                        </View>
                        <AdherenceChart
                          series={p.series}
                          height={44}
                          maxBars={days === '90' ? 30 : Number(days)}
                          hideFooter
                        />
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            )}
          </>
        )}

        {/* ── readings ──────────────────────────────────────────────────────── */}
        <SectionHead title="Your readings" />

        {recorded.length === 0 ? (
          <Card>
            <Empty
              icon="pulse-outline"
              title="No readings yet"
              body="Record a blood pressure, blood sugar, weight or temperature and it is kept here as a trend you and your doctor can read."
            />
          </Card>
        ) : (
          <>
            <Card pad>
              {/* Which measure. Only the ones this patient actually records --
                  six chips for somebody who tracks one number is five dead
                  controls. */}
              {recorded.length > 1 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  {recorded.map(k => {
                    const on = k === measure
                    return (
                      <Pressable
                        key={k}
                        onPress={() => pickMeasure(k)}
                        style={{
                          flexDirection: 'row', alignItems: 'center', gap: 6,
                          paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999,
                          backgroundColor: on ? t.q.sel : 'transparent',
                          borderWidth: 1, borderColor: on ? 'transparent' : t.q.line,
                        }}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                      >
                        <Ionicons name={MEASURES[k].icon as never} size={14} color={on ? t.q.primary : t.q.ink60} />
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: on ? t.q.primary : t.q.ink60 }}>
                          {MEASURES[k].short}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              )}

              {measure && (
                <>
                  <CardLabel>{MEASURES[measure].label}</CardLabel>
                  <View style={{ marginTop: 10 }}>
                    <ReadingTrend kind={measure} series={series} width={chartWidth} height={150} />
                  </View>
                  <View style={{ marginTop: 14 }}>
                    <Btn
                      label={`Record a ${MEASURES[measure].label.toLowerCase()}`}
                      icon="add"
                      variant="secondary"
                      onPress={() => setEntering(measure)}
                    />
                  </View>
                </>
              )}
            </Card>

            {/* The latest of each, so nothing the patient tracks is hidden
                behind a chip they have to find. */}
            <SectionHead title="Latest of each" />
            <Card>
              {recorded.map((k, i) => {
                const r = latest[k]!
                const band = bandOf(r)
                return (
                  <View key={k}>
                    {i > 0 && <Hair />}
                    <Row
                      icon={MEASURES[k].icon as never}
                      iconTone={band === 'normal' ? 'green' : band === 'raised' ? 'amber' : band === 'high' || band === 'low' ? 'red' : 'neutral'}
                      title={MEASURES[k].label}
                      sub={`${formatReading(r)} · ${whenPhrase(r.taken_at)}`}
                      onPress={() => pickMeasure(k)}
                      pill={band === 'normal' ? undefined : bandLabel(band)}
                      pillTone={band === 'raised' ? 'amber' : 'red'}
                    />
                  </View>
                )
              })}
            </Card>
          </>
        )}

        {/* Measures the patient has never recorded, offered once at the bottom
            rather than as six empty charts. */}
        {recorded.length < MEASURE_KINDS.length && (
          <>
            <SectionHead title="Start tracking something else" />
            <Card>
              {MEASURE_KINDS.filter(k => !latest[k]).map((k, i) => (
                <View key={k}>
                  {i > 0 && <Hair />}
                  <Row
                    icon={MEASURES[k].icon as never}
                    title={MEASURES[k].label}
                    sub={`Measured in ${unitLabel(MEASURES[k].unit)}`}
                    onPress={() => setEntering(k)}
                  />
                </View>
              ))}
            </Card>
          </>
        )}

        <View style={{ paddingHorizontal: 20, paddingVertical: 18 }}>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            Queue keeps these readings for you and your clinic. Nothing here is a diagnosis — if a
            reading worries you, contact your clinic rather than waiting for your next appointment.
          </Text>
        </View>
      </Body>

      {entering && user && (
        <RecordReadingSheet
          kind={entering}
          patientId={user.id}
          onClose={() => setEntering(null)}
          onSaved={async k => {
            setEntering(null)
            haptics.success()
            setMeasure(k)
            await load()
          }}
        />
      )}
    </Screen>
  )
}

/** Recording a reading that is not attached to any task. */
function RecordReadingSheet({ kind, patientId, onClose, onSaved }: {
  kind: MeasureKind
  patientId: string
  onClose: () => void
  onSaved: (k: MeasureKind) => void
}) {
  const { theme: t } = useTheme()
  const m = MEASURES[kind]
  const [value, setValue] = useState<ReadingValue>(emptyReading(kind))
  const [busy, setBusy] = useState(false)

  const ready = value.value != null && (m.fields.length < 2 || value.value2 != null)

  const save = async () => {
    setBusy(true)
    const res = await saveReading(patientId, {
      kind,
      value: value.value!,
      value2: value.value2,
      unit: value.unit,
    })
    setBusy(false)
    if ('error' in res) { Alert.alert('Could not save', res.error); return }
    onSaved(kind)
  }

  return (
    <Sheet title={m.label} sub="Recorded now, in your own record" onClose={onClose}>
      <View style={{ gap: 16 }}>
        <ReadingEntry kind={kind} value={value} onChange={setValue} autoFocus onSubmit={ready ? save : undefined} />
        <Btn grow label="Save" icon="checkmark" loading={busy} disabled={!ready} onPress={save} />
        <Text style={{ fontSize: 11.5, color: t.q.ink60, lineHeight: 17 }}>
          Dated now. If you are entering something you measured earlier, say so in the note on your
          next visit — the time matters for what the reading means.
        </Text>
      </View>
    </Sheet>
  )
}

function bandLabel(band: ReturnType<typeof bandOf>): string {
  return band === 'low' ? 'Low' : band === 'raised' ? 'Above usual' : band === 'high' ? 'High' : 'Usual'
}

/** "2 hours ago", "yesterday", "12 Nov" — whichever is shortest and true. */
function whenPhrase(iso: string): string {
  const then = new Date(iso)
  const mins = Math.round((Date.now() - then.getTime()) / 60_000)
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`
  const days = Math.round(hrs / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
}
