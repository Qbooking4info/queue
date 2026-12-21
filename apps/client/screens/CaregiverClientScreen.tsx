import { useCallback, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, useWindowDimensions, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Btn, Empty, Sheet, Notice, NUMS,
} from '@queue/shared/components/q'
import {
  AdherenceChart, AdherenceLegend, ReadingTrend, ReadingEntry, emptyReading, type ReadingValue,
} from '@queue/shared/components/care'
import { getClientOverview, type AssignmentScope, type ClientOverview } from '@queue/shared/lib/caregiver'
import { keepOccurrence, type TaskPrompt } from '@queue/shared/lib/carePlanDue'
import {
  MEASURES, MEASURE_KINDS, getReadingSeries, saveReading, formatReading, bandOf,
  type MeasureKind, type Reading,
} from '@queue/shared/lib/readings'

/**
 * One client, for the caregiver looking after them.
 *
 * The screen leads with what is outstanding right now and the action to deal
 * with it, because that is what a caregiver opened the app to do. History is
 * below it.
 *
 * Where the scope is watch-only, the actions are absent rather than present and
 * disabled: a greyed-out tick box invites a tap and then refuses it, which
 * reads as the app being broken rather than as a boundary the client set. The
 * boundary is stated in words instead.
 *
 * Everything written from here is attributed to the caregiver by a database
 * trigger, not by this screen -- a reading entered on somebody's behalf must
 * never be indistinguishable from one they took themselves.
 */

interface Props {
  navigation: any
  route: { params: { clientId: string; name?: string | null; scope: AssignmentScope; assignmentId?: string } }
}

export function CaregiverClientScreen({ navigation, route }: Props) {
  const { theme: t } = useTheme()
  const { width } = useWindowDimensions()
  const { clientId, name, scope } = route.params

  const [o, setO] = useState<ClientOverview | null>(null)
  const [measure, setMeasure] = useState<MeasureKind | null>(null)
  const [trend, setTrend] = useState<Reading[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [doing, setDoing] = useState<TaskPrompt | null>(null)
  const [entering, setEntering] = useState<MeasureKind | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const canRecord = scope === 'monitor_record'

  const load = useCallback(async () => {
    const next = await getClientOverview(
      { client_id: clientId, scope, clientName: name ?? null, clientCode: null },
      30,
    )
    setO(next)
    const recorded = MEASURE_KINDS.filter(k => next.latest[k])
    const pick = measure && recorded.includes(measure) ? measure : recorded[0] ?? null
    setMeasure(pick)
    setTrend(pick ? await getReadingSeries(clientId, pick, 30) : [])
    setRefreshing(false)
  }, [clientId, scope, name])

  useFocusEffect(useCallback(() => { load() }, [clientId]))

  const pick = async (k: MeasureKind) => {
    setMeasure(k)
    setTrend(await getReadingSeries(clientId, k, 30))
  }

  /** A plain tick. A task that wants a reading opens the sheet instead. */
  const tick = async (p: TaskPrompt) => {
    if (p.measure) { setDoing(p); return }
    setBusy(p.id)
    const err = await keepOccurrence({
      patientId: clientId, planId: p.planId, taskId: p.taskId, slot: p.slot, measure: null,
    })
    setBusy(null)
    if (err) Alert.alert('Could not tick that off', err)
    else { haptics.success(); await load() }
  }

  const recorded = o ? MEASURE_KINDS.filter(k => o.latest[k]) : []
  const chartWidth = Math.max(220, width - 40 - 28)

  return (
    <Screen>
      <AppBar
        title={name ?? 'Client'}
        sub={canRecord ? 'You can record on their behalf' : 'Watch only'}
        onBack={() => navigation.goBack()}
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        {o == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
        ) : (
          <>
            {/* ── outstanding now ───────────────────────────────────────────── */}
            <SectionHead title={o.outstanding ? 'Outstanding now' : 'Today'} />
            <Card>
              {o.dueToday.length === 0 ? (
                <Row icon="checkmark-done-outline" iconTone="green"
                  title="Nothing outstanding"
                  sub={o.plans.length ? 'Everything due so far has been done' : 'No active care plan'} />
              ) : o.dueToday.map((p, i) => (
                <View key={p.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon={(p.measure ? MEASURES[p.measure].icon : 'ellipse-outline') as never}
                    iconTone={p.overdue ? 'amber' : 'neutral'}
                    title={p.title}
                    sub={[
                      p.at ? (p.overdue ? `was due ${p.at}` : `due ${p.at}`) : 'due today',
                      p.slots > 1 ? `dose ${p.slot + 1} of ${p.slots}` : null,
                      p.planTitle,
                    ].filter(Boolean).join('  ·  ')}
                    right={canRecord
                      ? (
                        <Btn
                          small
                          label={p.measure ? `Enter ${MEASURES[p.measure].short}` : 'Done'}
                          icon={p.measure ? 'create-outline' : 'checkmark'}
                          loading={busy === p.id}
                          onPress={() => tick(p)}
                        />
                      )
                      : undefined}
                  />
                </View>
              ))}
            </Card>

            {/* The boundary, said once, where a disabled button would otherwise
                have been. */}
            {!canRecord && o.dueToday.length > 0 && (
              <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
                <Notice tone="neutral" icon="lock-closed-outline">
                  {name ?? 'This client'} has given you watch-only access, so you cannot tick these
                  off or enter readings. They can change that from their own Caregivers screen.
                </Notice>
              </View>
            )}

            {/* ── consistency ───────────────────────────────────────────────── */}
            <SectionHead title="Consistency" />
            {o.series ? (
              <Card pad>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
                  <Text style={[{ fontSize: 30, fontWeight: '800', letterSpacing: -1, color: t.q.ink }, NUMS]}>
                    {o.series.pct == null ? '—' : `${o.series.pct}%`}
                  </Text>
                  <Text style={{ flex: 1, fontSize: 12.5, color: t.q.ink60, lineHeight: 17 }}>
                    over the last 30 days
                  </Text>
                </View>
                <AdherenceChart series={o.series} height={84} maxBars={30} />
                <AdherenceLegend />
              </Card>
            ) : (
              <Card>
                <Empty icon="stats-chart-outline" title="No active plan"
                  body="There is nothing scheduled for this client at the moment." />
              </Card>
            )}

            {/* ── the plan itself ───────────────────────────────────────────── */}
            {o.plans.length > 0 && (
              <>
                <SectionHead title="Their plan" />
                <Card>
                  {o.plans.map((plan, pi) => (
                    <View key={plan.id}>
                      {pi > 0 && <Hair inset={0} />}
                      <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>
                        <Text style={{ fontSize: 14.5, fontWeight: '700', color: t.q.ink }}>{plan.title}</Text>
                        <Text style={{ fontSize: 12, color: t.q.ink60, marginTop: 2 }}>
                          {[plan.condition, plan.doctorName, plan.hospitalName].filter(Boolean).join(' · ')
                            || 'A goal they set themselves'}
                        </Text>
                      </View>
                      {plan.tasks.map(task => (
                        <Row
                          key={task.id}
                          compact
                          icon={(task.measure ? MEASURES[task.measure].icon : 'ellipse-outline') as never}
                          title={task.title}
                          sub={freqLabel(task.cadence, task.times_per_period)}
                        />
                      ))}
                    </View>
                  ))}
                </Card>
              </>
            )}

            {/* ── readings ──────────────────────────────────────────────────── */}
            <SectionHead title="Readings" />
            {recorded.length === 0 ? (
              <Card>
                <Empty
                  icon="pulse-outline"
                  title="No readings yet"
                  body={canRecord
                    ? 'Record one on their behalf and it is kept as a trend their clinic can read.'
                    : 'Nothing has been entered for this client.'}
                  action={canRecord ? 'Record a reading' : undefined}
                  onAction={canRecord ? () => setEntering('bp') : undefined}
                />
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
                      {canRecord && (
                        <View style={{ marginTop: 14 }}>
                          <Btn
                            variant="secondary"
                            label={`Record a ${MEASURES[measure].label.toLowerCase()}`}
                            icon="add"
                            onPress={() => setEntering(measure)}
                          />
                        </View>
                      )}
                    </>
                  )}
                </Card>

                <SectionHead title="Latest of each" />
                <Card>
                  {recorded.map((k, i) => {
                    const r = o.latest[k]!
                    const band = bandOf(r)
                    return (
                      <View key={k}>
                        {i > 0 && <Hair />}
                        <Row
                          icon={MEASURES[k].icon as never}
                          iconTone={band === 'normal' ? 'green' : band === 'raised' ? 'amber' : 'red'}
                          title={MEASURES[k].label}
                          sub={`${formatReading(r)} · ${new Date(r.taken_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}${r.source === 'caregiver' ? ' · entered by a caregiver' : ''}`}
                          onPress={() => pick(k)}
                        />
                      </View>
                    )
                  })}
                </Card>
              </>
            )}

            {o.nextAppointment && (
              <>
                <SectionHead title="Next appointment" />
                <Card>
                  <Row
                    icon="calendar-outline"
                    title={new Date(`${o.nextAppointment.date}T00:00:00`).toLocaleDateString('en-NG', {
                      weekday: 'long', day: 'numeric', month: 'long',
                    })}
                    sub={[o.nextAppointment.startTime, o.nextAppointment.hospitalName].filter(Boolean).join(' · ')}
                  />
                </Card>
              </>
            )}

            <View style={{ paddingHorizontal: 20, paddingVertical: 18 }}>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
                Anything you record here is marked as entered by you, not by {name ?? 'the client'}.
                They and their clinic can see which is which.
              </Text>
            </View>
          </>
        )}
      </Body>

      {/* Ticking a task that asks for a reading. */}
      {doing && (
        <OnBehalfSheet
          kind={doing.measure!}
          title={doing.title}
          clientName={name ?? 'this client'}
          onClose={() => setDoing(null)}
          onSave={async v => {
            const err = await keepOccurrence({
              patientId: clientId,
              planId: doing.planId,
              taskId: doing.taskId,
              slot: doing.slot,
              measure: doing.measure,
              value: v.value ?? undefined,
              value2: v.value2,
              unit: v.unit,
            })
            if (err) return err
            setDoing(null)
            haptics.success()
            await load()
            return null
          }}
        />
      )}

      {/* A reading not attached to a task. */}
      {entering && (
        <OnBehalfSheet
          kind={entering}
          title={MEASURES[entering].label}
          clientName={name ?? 'this client'}
          onClose={() => setEntering(null)}
          onSave={async v => {
            const res = await saveReading(clientId, {
              kind: entering, value: v.value!, value2: v.value2, unit: v.unit,
            })
            if ('error' in res) return res.error
            setEntering(null)
            haptics.success()
            setMeasure(entering)
            await load()
            return null
          }}
        />
      )}
    </Screen>
  )
}

/**
 * Entering a number for somebody else.
 *
 * Says whose record it is going into, every time. A caregiver working through
 * four clients in an afternoon is exactly who mis-files a reading, and the one
 * thing that prevents it is the name being on the screen they are typing into.
 */
function OnBehalfSheet({ kind, title, clientName, onClose, onSave }: {
  kind: MeasureKind
  title: string
  clientName: string
  onClose: () => void
  onSave: (v: ReadingValue) => Promise<string | null>
}) {
  const { theme: t } = useTheme()
  const m = MEASURES[kind]
  const [value, setValue] = useState<ReadingValue>(emptyReading(kind))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ready = value.value != null && (m.fields.length < 2 || value.value2 != null)

  const go = async () => {
    setBusy(true); setError(null)
    const err = await onSave(value)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <Sheet title={title} sub={`Into ${clientName}'s record`} onClose={onClose}>
      <View style={{ gap: 16 }}>
        <ReadingEntry kind={kind} value={value} onChange={setValue} autoFocus onSubmit={ready ? go : undefined} />
        {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}
        <Btn grow label="Save" icon="checkmark" loading={busy} disabled={!ready} onPress={go} />
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
          This is recorded as {clientName}&apos;s reading, entered by you. It is dated now.
        </Text>
      </View>
    </Sheet>
  )
}

function freqLabel(cadence: string, per: number): string {
  const n = Math.max(1, per ?? 1)
  if (cadence === 'once') return 'Once'
  const period = cadence === 'daily' ? 'day' : cadence === 'weekly' ? 'week' : 'month'
  if (n === 1) return cadence === 'daily' ? 'Every day' : `Once a ${period}`
  if (n === 2) return `Twice a ${period}`
  return `${n} times a ${period}`
}
