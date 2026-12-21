import { useCallback, useEffect, useState } from 'react'
import { View, Modal, ActivityIndicator } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { supabase } from '@queue/shared/lib/supabase'
import { haptics } from '@queue/shared/lib/haptics'
import { Field, Chip, Btn, CardLabel } from '@queue/shared/components/q'
import { getClinicsForHospital, findEmergencyClinic } from '@queue/shared/lib/api'
import {
  REMINDER_OPTIONS, DEFAULT_REMINDER_MINUTES, bedSpaceIsDue, minutesSince, humanMinutes,
} from '@queue/shared/lib/bedSpace'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

/** How long the prompt stays away after the server refused the write. */
const FAILURE_SNOOZE_MINUTES = 15

/**
 * The recurring bed-space prompt for the emergency desk.
 *
 * There is no close button, no back-button dismissal, and nothing remembers a
 * "not now" -- the only thing that clears it is entering the numbers. That is
 * deliberate and was asked for: a patient in an emergency is shown this count
 * before deciding whether to travel here, and a hospital that quietly stops
 * answering sends people to a full ward. The desk chooses how often it is asked
 * (10 min to 5 h); it does not choose whether.
 *
 * One exception, and it is not a "not now": if the SERVER refuses the write, a
 * close button appears. Without it the app is bricked -- the modal covers
 * everything, the only exit is a save that cannot succeed, and the desk cannot
 * even reach Settings to sign out. That is exactly what a newly registered
 * hospital hit when the app was newer than the deployed API and every PATCH came
 * back 401. Refusing to answer still is not an option; this snoozes for
 * FAILURE_SNOOZE_MINUTES and comes straight back.
 *
 * Who sees it: a hospital_admin, or a clinic_admin/front_desk assigned to the
 * hospital's emergency clinic. A single-clinic hospital has no separate
 * emergency clinic, so its desk is the emergency desk. This mirrors exactly who
 * PATCH /api/hospitals/[id]/bed-space will accept a write from, so nobody is
 * ever shown a prompt they cannot answer.
 */
export function BedSpacePrompt() {
  const { theme: t } = useTheme()
  const { staffProfile } = useAuth()
  const hospitalId = staffProfile?.hospitalId
  const role       = staffProfile?.role
  const clinicId   = (staffProfile as any)?.clinicId ?? null

  const [eligible,  setEligible]  = useState(false)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [reminder,  setReminder]  = useState(DEFAULT_REMINDER_MINUTES)
  const [free,  setFree]  = useState('')
  const [total, setTotal] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  // Server refusals only -- a validation problem is caught before patch() runs.
  const [failures, setFailures] = useState(0)
  const [snoozedUntil, setSnoozedUntil] = useState<number | null>(null)
  const [, tick] = useState(0)

  useEffect(() => {
    const i = setInterval(() => tick(n => n + 1), 20_000)
    return () => clearInterval(i)
  }, [])

  const refresh = useCallback(async () => {
    // staffProfile.role on this app is only ever front_desk | clinic_admin |
    // hospital_admin; a crew or doctor account never reaches StaffStack.
    if (!hospitalId || !role) { setChecked(true); return }

    const { data } = await supabase.from('hospitals')
      .select('clinic_model, emergency_hours, beds_free, beds_total, bed_space_updated_at, bed_space_reminder_minutes')
      .eq('id', hospitalId).maybeSingle()
    const h = data as any
    if (!h) { setChecked(true); return }

    let allowed = role === 'hospital_admin'
    if (!allowed && (role === 'clinic_admin' || role === 'front_desk')) {
      if (h.clinic_model === 'multi') {
        // Staff of General Surgery are not the emergency desk and must not be
        // asked for its bed count.
        const clinics = await getClinicsForHospital(String(hospitalId))
        const er = findEmergencyClinic(clinics)
        allowed = !!er && clinicId === er.id
      } else {
        allowed = true
      }
    }

    // A hospital that does not run an emergency service has no emergency beds
    // to report, and should not be nagged for a number that means nothing.
    if (allowed && h.clinic_model !== 'multi' && h.emergency_hours === false) allowed = false

    setEligible(allowed)
    setFree(h.beds_free   == null ? '' : String(h.beds_free))
    setTotal(h.beds_total == null ? '' : String(h.beds_total))
    setUpdatedAt(h.bed_space_updated_at ?? null)
    setReminder(h.bed_space_reminder_minutes ?? DEFAULT_REMINDER_MINUTES)
    setChecked(true)
  }, [hospitalId, role, clinicId])

  useEffect(() => { refresh() }, [refresh])

  /**
   * Never throws. `fetch` rejects outright on a failed preflight, a dropped
   * connection or a sleeping API -- and an unguarded reject here left the Save
   * button spinning for ever, because the `setSaving(false)` after the call was
   * skipped along with everything else. The desk saw a hang instead of a reason.
   */
  async function patch(body: Record<string, unknown>): Promise<any | null> {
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
        setFailures(n => n + 1)
        haptics.error()
        Alert.alert('Could not update', payload?.error?.message ?? payload?.error ?? 'Please try again in a moment.')
        return null
      }
      return payload
    } catch {
      setFailures(n => n + 1)
      haptics.error()
      Alert.alert('Could not reach the hospital system',
        'The bed count was not saved. Check the connection and try again.')
      return null
    }
  }

  async function submit() {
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
    setFailures(0)
    setSnoozedUntil(null)
    // Deliberately now(), not body.bed_space_updated_at: the desk HAS just
    // answered, so the prompt is satisfied whatever the row says. Trusting the
    // returned timestamp is what kept this modal up after a 200 when the count
    // had not changed -- see the matching note in the route.
    setUpdatedAt(new Date().toISOString())
  }

  async function pickInterval(minutes: number) {
    haptics.tap()
    const previous = reminder
    setReminder(minutes)
    const body = await patch({ reminderMinutes: minutes })
    if (!body) setReminder(previous)
  }

  function snooze() {
    haptics.tap()
    setSnoozedUntil(Date.now() + FAILURE_SNOOZE_MINUTES * 60_000)
  }

  // The 20-second tick above re-renders this, so the snooze expires by itself.
  const stuck   = failures > 0
  const snoozed = snoozedUntil != null && Date.now() < snoozedUntil
  const due = eligible && checked && bedSpaceIsDue(updatedAt, reminder) && !snoozed
  if (!due) return null

  const mins = minutesSince(updatedAt)

  return (
    <Modal visible transparent animationType="fade"
      // Android's hardware back must not dismiss this while saving still works;
      // once the server has refused, back is a second way out of the lockout.
      onRequestClose={() => { if (stuck) snooze() }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View style={{ width: '100%', maxWidth: 440, borderRadius: 20, padding: 18, gap: 14,
          backgroundColor: t.q.surface, borderWidth: 1, borderColor: t.q.line }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: t.q.ink }}>
              How many emergency beds are free?
            </Text>
            <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60 }}>
              {mins == null
                ? 'This has never been reported. Patients and ambulance crews are deciding whether to come here.'
                : `Last answered ${humanMinutes(mins)} ago. Enter the current count to continue.`}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="Free now" value={free} onChangeText={setFree}
                keyboardType="number-pad" placeholder="e.g. 2" autoFocus />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Beds in total" value={total} onChangeText={setTotal}
                keyboardType="number-pad" placeholder="e.g. 10" />
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <CardLabel>Ask me again every</CardLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REMINDER_OPTIONS.map(o => (
                <Chip key={o.minutes} label={o.label} on={reminder === o.minutes}
                  onPress={() => pickInterval(o.minutes)} />
              ))}
            </View>
          </View>

          <Btn grow label="Publish this count" icon="checkmark-circle-outline"
            loading={saving} onPress={submit} />

          {stuck && (
            <Btn grow variant="secondary" label={`Close and try again in ${FAILURE_SNOOZE_MINUTES} min`}
              icon="time-outline" disabled={saving} onPress={snooze} />
          )}

          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            {stuck
              ? 'The count did not save, so this is not being held against you — it will ask again shortly. If it keeps failing, your hospital system may need attention.'
              : 'This cannot be closed without answering — choose a longer interval above if it comes too often.'}
          </Text>
        </View>
      </View>
    </Modal>
  )
}
