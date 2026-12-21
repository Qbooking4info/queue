import { useCallback, useState, useEffect } from 'react'
import { View, ActivityIndicator } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useFocusEffect } from '@react-navigation/native'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { supabase } from '@queue/shared/lib/supabase'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, Row, Hair, SectionHead, Notice, Btn, BottomBar,
  Stat, StatStrip, Mono, CardLabel, Field, Chip, Empty,
} from '@queue/shared/components/q'
import {
  REMINDER_OPTIONS, DEFAULT_REMINDER_MINUTES, bedSpaceIsDue, minutesSince, humanMinutes,
} from '@queue/shared/lib/bedSpace'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

const LIVE = new Set(['matched', 'en_route_to_patient', 'on_scene', 'transporting', 'arrived_at_destination'])

interface Inbound { id: string; status: string; eta_seconds: number | null; triage_level: number | null }

/**
 * Emergency bed space.
 *
 * This screen used to be "Ward & triage capacity": one of four words
 * ('enough' | 'limited' | 'very_limited' | 'none') published by hand, plus a
 * per-bed board of every ward in the building (hospital_beds, 20261121000004)
 * that derived the word when a hospital had filled it in.
 *
 * Both are gone (20261213000003). Nobody in a Nigerian hospital keeps a live
 * per-bed register in a phone app, and bed space only ever mattered for one
 * question: can the emergency department take this patient now. So this is two
 * numbers -- free, and total -- entered by the emergency desk. "Limited" is 3
 * beds at a 10-bed clinic and 300 at a 1000-bed one; the patient deciding
 * whether to travel here, and the crew deciding where to drive, need the
 * number. The published word still exists for every existing reader and is
 * derived from these two by trigger.
 *
 * The desk also picks how often it is prompted (10 min to 5 h). It does not
 * get to pick "never" -- see BedSpacePrompt.
 */
export function BedsScreen({ navigation }: { navigation: any }) {
  const { theme: t } = useTheme()
  const { staffProfile } = useAuth()
  const hospitalId = staffProfile?.hospitalId

  const [free, setFree]           = useState('')
  const [total, setTotal]         = useState('')
  const [reminder, setReminder]   = useState<number>(DEFAULT_REMINDER_MINUTES)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [inbound, setInbound]     = useState<Inbound[]>([])
  const [loading, setLoading]     = useState(true)
  const [saving, setSaving]       = useState(false)
  const [, tick]                  = useState(0)

  // The "x min ago" line and the due warning have to move while the screen is
  // open -- a desk leaves this up for a whole shift.
  useEffect(() => {
    const i = setInterval(() => tick(n => n + 1), 20_000)
    return () => clearInterval(i)
  }, [])

  const load = useCallback(async () => {
    // No hospital on the session means there is nothing to load and never
    // will be -- returning without clearing `loading` left the screen on a
    // spinner for ever rather than saying so.
    if (!hospitalId) { setLoading(false); return }
    const { data } = await supabase.from('hospitals')
      .select('beds_free, beds_total, bed_space_updated_at, bed_space_reminder_minutes')
      .eq('id', hospitalId).maybeSingle()
    if (data) {
      const d = data as any
      setFree(d.beds_free  == null ? '' : String(d.beds_free))
      setTotal(d.beds_total == null ? '' : String(d.beds_total))
      setUpdatedAt(d.bed_space_updated_at ?? null)
      setReminder(d.bed_space_reminder_minutes ?? DEFAULT_REMINDER_MINUTES)
    }
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) {
        const res = await fetch(`${API_URL}/api/ambulances`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) {
          const body = await res.json()
          setInbound(((body.requests ?? []) as any[])
            .filter(r => r.is_inbound && LIVE.has(r.status))
            .map(r => ({ id: r.id, status: r.status, eta_seconds: r.eta_seconds ?? null, triage_level: r.triage_level ?? null })))
        }
      }
    } catch { /* the count still works without the ambulance list */ }
    setLoading(false)
  }, [hospitalId])

  useFocusEffect(useCallback(() => { load() }, [load]))

  /**
   * Never throws. `fetch` rejects outright on a failed preflight, a dropped
   * connection or a sleeping API -- and an unguarded reject here left the Save
   * button spinning for ever, because the `setSaving(false)` after the call was
   * skipped along with everything else. The desk saw a hang instead of a reason.
   */
  async function patch(body: Record<string, unknown>): Promise<any | null> {
    if (!hospitalId) return null
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${API_URL}/api/hospitals/${hospitalId}/bed-space`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify(body),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        haptics.error()
        Alert.alert('Could not update', payload?.error?.message ?? payload?.error ?? 'Please try again in a moment.')
        return null
      }
      return payload
    } catch {
      haptics.error()
      Alert.alert('Could not reach the hospital system',
        'The bed count was not saved. Check the connection and try again.')
      return null
    }
  }

  async function publish() {
    const f = Number(free), tt = Number(total)
    if (free.trim() === '' || total.trim() === '' || !Number.isInteger(f) || !Number.isInteger(tt)) {
      Alert.alert('Two numbers needed', 'How many emergency beds are free, and how many there are in total.')
      return
    }
    if (tt < 1) { Alert.alert('Check the total', 'Total beds must be at least 1.'); return }
    if (f > tt) { Alert.alert('Check the numbers', 'Free beds cannot be more than the total.'); return }
    setSaving(true)
    const body = await patch({ bedsFree: f, bedsTotal: tt })
    setSaving(false)
    if (!body) return
    haptics.success()
    setUpdatedAt(body.bed_space_updated_at ?? new Date().toISOString())
  }

  async function pickInterval(minutes: number) {
    haptics.tap()
    const previous = reminder
    setReminder(minutes)
    const body = await patch({ reminderMinutes: minutes })
    if (!body) setReminder(previous)
  }

  const freeNum  = free.trim()  === '' ? null : Number(free)
  const totalNum = total.trim() === '' ? null : Number(total)
  const reported = freeNum != null && totalNum != null && totalNum > 0
  const mins = minutesSince(updatedAt)
  const due  = bedSpaceIsDue(updatedAt, reminder)
  const occupied = reported ? Math.max(0, (totalNum as number) - (freeNum as number)) : null

  return (
    <Screen>
      <AppBar title="Emergency bed space"
        sub="What patients and ambulance crews are told"
        onBack={navigation?.canGoBack?.() ? () => navigation.goBack() : undefined} />

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.q.primary} />
        </View>
      ) : !hospitalId ? (
        <Card style={{ marginTop: 12 }}>
          <Empty icon="business-outline" title="No hospital on this account"
            body="Bed space belongs to a hospital. Sign in with a hospital staff account to set it." />
        </Card>
      ) : (
        <Body>
          {due && (
            <Notice tone="amber" icon="time-outline">
              {mins == null
                ? 'This has never been reported. Patients choosing an emergency hospital are being shown nothing.'
                : `Last answered ${humanMinutes(mins)} ago. Patients and crews are deciding where to go on it.`}
            </Notice>
          )}

          {reported && (
            <Card>
              <StatStrip flat>
                <Stat label="Free" value={freeNum as number}
                  tone={freeNum === 0 ? 'red' : undefined} note="can take a patient" />
                <Stat label="In use" value={occupied as number} note="occupied" />
                <Stat label="Total" value={totalNum as number} note="emergency beds" last />
              </StatStrip>
            </Card>
          )}

          <SectionHead title="How many are free right now?" />
          <Card>
            <View style={{ padding: 14, gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Free now" value={free} onChangeText={setFree}
                    keyboardType="number-pad" placeholder="e.g. 2" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Beds in total" value={total} onChangeText={setTotal}
                    keyboardType="number-pad" placeholder="e.g. 10" />
                </View>
              </View>
              <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>
                Patients see this number, not a word. 2 of 10 and 200 of 1,000 are both
                &ldquo;20% free&rdquo; — only one of them has room for the next four people.
              </Text>
            </View>
          </Card>

          <SectionHead title="Remind this desk every" />
          <Card>
            <View style={{ padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {REMINDER_OPTIONS.map(o => (
                  <Chip key={o.minutes} label={o.label} on={reminder === o.minutes}
                    onPress={() => pickInterval(o.minutes)} />
                ))}
              </View>
              <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>
                The reminder cannot be switched off — choose how often it comes instead.
                Someone in an emergency is shown this count before deciding whether to travel here.
              </Text>
            </View>
          </Card>

          {inbound.length > 0 && (
            <>
              <SectionHead title="Coming to you" action="Ambulance desk"
                onAction={() => navigation.navigate('AmbulanceRequests')} />
              <Card>
                {inbound.map((r, i) => (
                  <View key={r.id}>
                    {i > 0 && <Hair />}
                    <Row
                      icon="medical" iconTone="red"
                      title={r.triage_level != null ? `P${r.triage_level} patient` : 'Patient inbound'}
                      sub={r.status.replace(/_/g, ' ')}
                      right={r.eta_seconds != null
                        ? <Mono size={13} weight="700" color={t.q.red}>{Math.round(r.eta_seconds / 60)} min</Mono>
                        : undefined}
                      chevron
                      onPress={() => navigation.navigate('AmbulanceRequests')}
                    />
                  </View>
                ))}
              </Card>
            </>
          )}

          <View style={{ height: 12 }} />
          <CardLabel>
            The ward-by-ward bed board was removed. Only the emergency department reports bed
            space now, and only as these two numbers.
          </CardLabel>
        </Body>
      )}

      <BottomBar meta={
        <>
          <Mono size={12} weight="700" color={freeNum === 0 ? t.q.red : t.q.ink60}>
            {reported ? `${freeNum} free of ${totalNum}` : 'Not reported'}
          </Mono>
          {mins != null && (
            <>
              <Text style={{ marginHorizontal: 7, color: t.q.ink60 }}>·</Text>
              <Mono size={12}>{humanMinutes(mins)} ago</Mono>
            </>
          )}
        </>
      }>
        <Btn grow label={reported ? 'Update bed space' : 'Publish bed space'}
          icon="checkmark-circle-outline" loading={saving} onPress={publish} />
      </BottomBar>
    </Screen>
  )
}
