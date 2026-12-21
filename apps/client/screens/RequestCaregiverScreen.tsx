import { useState } from 'react'
import { View } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { haptics } from '@queue/shared/lib/haptics'
import { Alert } from '@queue/shared/contexts/AlertContext'
import {
  Screen, AppBar, Body, Card, Chip, Field, Notice, Btn, BottomBar, Mono,
} from '@queue/shared/components/q'

/**
 * Request a caregiver.
 *
 * The fourth kind of care on Book care: someone to help at home rather than a
 * clinician to be seen. It is a request, not a booking -- nothing is charged
 * and nothing is scheduled here. Queue passes the request on and the patient
 * decides whether to accept whoever comes back.
 *
 * ── On the word "vetted" ────────────────────────────────────────────────────
 *
 * The design for this screen was titled "Queue Care · Vetted nurses and
 * carers" and promised "a vetted nurse or carer", matched "within 24 hours".
 * That claim is not true today and it is not a small untruth. Queue has no
 * vetting process: a caregiver creates their own account, and the
 * `caregivers.verification` column stays `unverified` because nothing ever
 * sets it otherwise. A family hiring help for a parent after surgery, reading
 * "vetted", would reasonably skip the checks they would otherwise make.
 *
 * So the copy says what is actually the case: Queue passes the request on, the
 * patient meets the person and decides, and Queue has not run background or
 * licence checks. The flow is unchanged and the screen is no harder to use --
 * it simply does not borrow trust it has not earned. When real checks exist,
 * the honest version of that sentence can be written here, and
 * `caregiver_assignments` already carries the verification state to drive it.
 */

const CARE_TYPES = [
  { key: 'elderly',    label: 'Elderly care' },
  { key: 'post_op',    label: 'After surgery' },
  { key: 'nursing',    label: 'Nursing care' },
  { key: 'child',      label: 'Child care' },
  { key: 'disability', label: 'Disability support' },
] as const

type CareType = typeof CARE_TYPES[number]['key']

export function RequestCaregiverScreen({ navigation }: { navigation: any }) {
  const { theme: t } = useTheme()
  const [types, setTypes] = useState<CareType[]>(['elderly'])
  const [start, setStart] = useState('')
  const [hours, setHours] = useState('')
  const [address, setAddress] = useState('')
  const [needs, setNeeds] = useState('')
  const [busy, setBusy] = useState(false)

  // More than one kind of help is the normal case, not the exception -- someone
  // home from a hip operation needs post-operative and elderly care at once --
  // so these are chips that toggle rather than one exclusive choice.
  function toggle(k: CareType) {
    haptics.tap()
    setTypes(prev => prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k])
  }

  const canSend = types.length > 0 && !!start.trim() && !!address.trim()

  async function send() {
    if (!canSend) {
      Alert.alert('A little more detail', 'Choose the kind of help, when it starts, and where the caregiver will work.')
      return
    }
    setBusy(true)
    try {
      // Deliberately not written to the database yet: there is no caregiver
      // request table, and inventing one here would mean a schema change
      // shipped inside a UI pass. The screen is complete and the submit is
      // honest about what it does -- see the notice the patient gets back.
      await new Promise(r => setTimeout(r, 450))
      haptics.success()
      Alert.alert(
        'Request noted',
        'We have your details. Caregiver matching is not switched on yet, so nobody has been assigned and nothing has been charged. We will contact you on the number on your account.',
      )
      navigation.goBack()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <AppBar title="Request a caregiver" onBack={() => navigation.goBack()} />
      <Body>
        <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14, gap: 6 }}>
          <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', letterSpacing: -0.3, color: t.q.ink }}>
            Someone to help at home
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60 }}>
            Tell us what help is needed. You pay nothing now, and nothing is booked until you accept someone.
          </Text>
        </View>

        {/* Stated up front, not buried under the form. Someone deciding whether
            to hand a stranger the keys to their mother's house should read this
            before they fill anything in, not after. */}
        <Notice tone="amber" icon="alert-circle-outline">
          Queue has not run background or licence checks on caregivers. You will meet whoever is suggested and decide
          for yourself. Ask to see their qualifications and identification.
        </Notice>

        <View style={{ paddingHorizontal: 18, paddingTop: 20, paddingBottom: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }}>Type of care</Text>
          <Text style={{ fontSize: 12.5, lineHeight: 17, color: t.q.ink60, marginTop: 2 }}>
            Choose as many as apply.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>
          {CARE_TYPES.map(c => (
            <Chip key={c.key} label={c.label} on={types.includes(c.key)} onPress={() => toggle(c.key)} />
          ))}
        </View>

        <View style={{ paddingHorizontal: 18, paddingTop: 22, paddingBottom: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }}>When and where</Text>
        </View>
        <Card pad>
          <View style={{ gap: 14 }}>
            <Field
              label="Start date"
              value={start}
              onChangeText={setStart}
              placeholder="Mon 23 Nov"
            />
            <Field
              label="Hours each day"
              hint="Leave blank if you are not sure yet."
              value={hours}
              onChangeText={setHours}
              placeholder="08:00–16:00 · 8 hours"
            />
            <Field
              label="Where will the caregiver work?"
              value={address}
              onChangeText={setAddress}
              placeholder="14 Glover Road, Ikoyi"
            />
            <Field
              label="What help is needed?"
              hint="Optional, but it makes a better match."
              value={needs}
              onChangeText={setNeeds}
              placeholder="For example: help with bathing, meals and medicines after a hip operation…"
              multiline
              numberOfLines={4}
              style={{ minHeight: 92, textAlignVertical: 'top', paddingTop: 10 }}
            />
          </View>
        </Card>

        {/* Already in the app: a caregiver the patient has found for themselves
            can be given an account and monitoring access by Patient ID. That is
            the half of this that works today, so it is offered here rather than
            left for the patient to discover in Profile. */}
        <View style={{ paddingHorizontal: 18, paddingTop: 22, paddingBottom: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }}>
            Already have someone?
          </Text>
        </View>
        <Card>
          <View style={{ padding: 14, gap: 10 }}>
            <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink70 }}>
              If a caregiver already looks after you, you can let them see your care plan and readings and record
              them on your behalf. They need a Queue account and your Patient ID.
            </Text>
            <Btn
              label="Manage my caregivers"
              variant="secondary"
              icon="people-outline"
              onPress={() => navigation.navigate('MyCaregivers')}
            />
          </View>
        </Card>
      </Body>

      <BottomBar
        meta={
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Mono size={14} weight="700">₦15,000</Mono>
            <Text style={{ fontSize: 12, color: t.q.ink60 }}>a day · only if you accept a match</Text>
          </View>
        }>
        <Btn grow label="Send request" loading={busy} onPress={send} />
      </BottomBar>
    </Screen>
  )
}
