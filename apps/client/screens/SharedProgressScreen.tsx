import { useCallback, useState } from 'react'
import { View, ActivityIndicator, RefreshControl, useWindowDimensions, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Empty, Notice,
} from '@queue/shared/components/q'
import { AdherenceChart, AdherenceLegend, ReadingTrend } from '@queue/shared/components/care'
import { loadPlans } from '@queue/shared/lib/carePlanDue'
import { type AdherenceSeries } from '@queue/shared/lib/carePlanAdherence'
import {
  MEASURES, MEASURE_KINDS, getReadingSeries, getLatestReadings,
  formatReading, bandOf, type MeasureKind, type Reading,
} from '@queue/shared/lib/readings'
import { SCOPE_COPY, sharedAdherence, type ShareScope } from '@queue/shared/lib/careSharing'

/**
 * Somebody else's progress, as much of it as they chose to share.
 *
 * The screen is built to make the limit of the share visible rather than
 * invisible. A viewer who was given adherence only sees a chart and a line
 * saying readings were not shared -- not a screen with a silently missing
 * section, which reads as the other person having recorded nothing.
 *
 * The scope is passed in for the layout, but it is NOT the access control: the
 * database's own policies decide what comes back, keyed on shared_with_me(). A
 * viewer who tampered with the navigation parameter would get an empty readings
 * list from the server, not somebody's blood pressure.
 */

interface Props {
  navigation: any
  route: { params: { patientId: string; name?: string | null; scope: ShareScope } }
}

export function SharedProgressScreen({ navigation, route }: Props) {
  const { theme: t } = useTheme()
  const { width } = useWindowDimensions()
  const { patientId, name, scope } = route.params

  const [series, setSeries] = useState<AdherenceSeries | null>(null)
  const [planTitles, setPlanTitles] = useState<string[]>([])
  const [latest, setLatest] = useState<Partial<Record<MeasureKind, Reading>>>({})
  const [measure, setMeasure] = useState<MeasureKind | null>(null)
  const [trend, setTrend] = useState<Reading[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const seesReadings = scope === 'adherence_readings' || scope === 'full'
  const seesPlan = scope === 'full'

  const load = useCallback(async () => {
    // The chart comes from the shared_care_* RPCs, which hand back the schedule
    // with titles stripped. That is what lets the narrowest scope -- "progress
    // only" -- show a real consistency figure without disclosing that a task is
    // called "Metformin 500mg". Reading care_plans directly would show nothing
    // at that scope, because the policy rightly refuses it.
    setSeries(await sharedAdherence(patientId, 30))

    // Plan names only at the widest scope, where the patient has agreed their
    // conditions can be seen.
    if (seesPlan) {
      const { plans } = await loadPlans(patientId)
      setPlanTitles(plans.map(p => p.title))
    } else {
      setPlanTitles([])
    }

    if (seesReadings) {
      const lat = await getLatestReadings(patientId)
      setLatest(lat)
      const recorded = MEASURE_KINDS.filter(k => lat[k])
      const pick = recorded[0] ?? null
      setMeasure(pick)
      setTrend(pick ? await getReadingSeries(patientId, pick, 30) : [])
    }

    setLoading(false)
    setRefreshing(false)
  }, [patientId, seesReadings, seesPlan])

  useFocusEffect(useCallback(() => { load() }, [load]))

  const pick = async (k: MeasureKind) => {
    setMeasure(k)
    setTrend(await getReadingSeries(patientId, k, 30))
  }

  const recorded = MEASURE_KINDS.filter(k => latest[k])
  const chartWidth = Math.max(220, width - 40 - 28)

  return (
    <Screen>
      <AppBar
        title={name ?? 'Shared progress'}
        sub={SCOPE_COPY[scope].label}
        onBack={() => navigation.goBack()}
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        {/* What this viewer is and is not seeing, said once at the top. */}
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 }}>
          <Notice tone="neutral" icon="eye-outline">
            {name ?? 'This patient'} shared: {SCOPE_COPY[scope].detail.toLowerCase()} They can stop
            this at any time.
          </Notice>
        </View>

        {loading ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
        ) : (
          <>
            <SectionHead title="Daily consistency" />
            {series ? (
              <Card pad>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
                  <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: -1, color: t.q.ink }}>
                    {series.pct == null ? '—' : `${series.pct}%`}
                  </Text>
                  <Text style={{ flex: 1, fontSize: 12.5, color: t.q.ink60, lineHeight: 17 }}>
                    over the last 30 days
                  </Text>
                </View>
                <AdherenceChart series={series} height={84} maxBars={30} />
                <AdherenceLegend />
                {seesPlan && planTitles.length > 0 && (
                  <Text style={{ fontSize: 11.5, color: t.q.ink60, marginTop: 10 }}>
                    {planTitles.join(' · ')}
                  </Text>
                )}
              </Card>
            ) : (
              <Card>
                <Empty
                  icon="stats-chart-outline"
                  title="Nothing to measure"
                  body="They have no active care plan at the moment, so there is no consistency to chart yet."
                />
              </Card>
            )}

            {/* ── readings ─────────────────────────────────────────────────── */}
            <SectionHead title="Readings" />
            {!seesReadings ? (
              <Card>
                <Empty
                  icon="lock-closed-outline"
                  title="Readings are not shared"
                  body="This share covers consistency only. Readings — blood pressure, sugar, weight — stay private unless they choose otherwise."
                />
              </Card>
            ) : recorded.length === 0 ? (
              <Card>
                <Empty icon="pulse-outline" title="No readings recorded"
                  body="Nothing has been entered yet." />
              </Card>
            ) : (
              <>
                <Card pad>
                  {recorded.length > 1 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                      {recorded.map(k => {
                        const on = k === measure
                        return (
                          <Pressable
                            key={k}
                            onPress={() => pick(k)}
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
                        <ReadingTrend kind={measure} series={trend} width={chartWidth} height={150} />
                      </View>
                    </>
                  )}
                </Card>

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
                          iconTone={band === 'normal' ? 'green' : band === 'raised' ? 'amber' : 'red'}
                          title={MEASURES[k].label}
                          sub={`${formatReading(r)} · ${new Date(r.taken_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}`}
                          onPress={() => pick(k)}
                        />
                      </View>
                    )
                  })}
                </Card>
              </>
            )}

            <View style={{ paddingHorizontal: 20, paddingVertical: 18 }}>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
                This is what {name ?? 'they'} recorded themselves. It is not a clinical record and
                should not be treated as one — if something here concerns you, the right step is to
                tell them to contact their clinic.
              </Text>
            </View>
          </>
        )}
      </Body>
    </Screen>
  )
}
