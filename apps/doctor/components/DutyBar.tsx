import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@queue/shared/lib/supabase'
import { setMyAvailability, type DoctorAvailability } from '@queue/shared/lib/api'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { DutyBanner } from '@queue/shared/components/q'

/**
 * Keeps the app's duty palette in step with `doctors.availability_status`, and
 * puts the banner above every screen while the doctor is not taking patients.
 *
 * It is mounted at the root rather than on the dashboard because the state is
 * about the doctor, not the screen: walking into the queue or a consultation
 * must not make the app look as though the break had ended.
 */
export function DutyBar() {
  const { doctorProfile } = useAuth()
  const { duty, setDuty } = useTheme()
  const [busy, setBusy] = useState(false)
  const [since, setSince] = useState<string | null>(null)
  const prev = useRef<DoctorAvailability>('on_duty')

  // The stored row carries no "changed at", and `updated_at` moves whenever
  // anything on the doctor changes, so it cannot stand in for one. The time is
  // therefore only shown for a break this app watched begin; otherwise the
  // banner says "queue held" and claims nothing about when.
  useEffect(() => {
    if (duty !== prev.current) {
      setSince(duty === 'on_break'
        ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
        : null)
      prev.current = duty
    }
  }, [duty])

  const load = useCallback(async () => {
    if (!doctorProfile?.doctorId) return
    const { data } = await supabase
      .from('doctors')
      .select('availability_status')
      .eq('id', doctorProfile.doctorId)
      .maybeSingle()
    const av = (data as { availability_status?: string } | null)?.availability_status
    if (av === 'on_duty' || av === 'on_break' || av === 'off_duty') {
      prev.current = av            // a state found already in progress has no known start
      setDuty(av)
    }
  }, [doctorProfile?.doctorId, setDuty])

  useEffect(() => { load() }, [load])

  async function goOnDuty() {
    setBusy(true)
    const err = await setMyAvailability('on_duty')
    setBusy(false)
    if (err) { Alert.alert('Could not go back on duty', err); return }
    setDuty('on_duty')
  }

  return <DutyBanner since={since} onEnd={goOnDuty} busy={busy} />
}
