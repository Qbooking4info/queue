import { useState } from 'react'
import { View, KeyboardAvoidingView } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import {
  Screen, AppBar, Body, Field, Notice, Btn, BottomBar, Chip, CardLabel,
} from '@queue/shared/components/q'
import { useAuth }  from '@queue/shared/contexts/AuthContext'
import { supabase } from '@queue/shared/lib/supabase'
import { haptics }  from '@queue/shared/lib/haptics'
import {
  OWNERSHIP_OPTIONS, OWNERSHIP_GROUPS, ownershipProblem, asksOwnerContact,
} from '@queue/shared/lib/hospitalOwnership'
import { PasswordInput, PasswordChecklist, TermsCheckbox, passwordProblem, cleanReferral } from '@queue/shared/components/ui/PasswordField'

interface Props { navigation: any }

// Registers the FACILITY, not the person. The first thing asked is the
// hospital's name, then who runs it; the account's email and password come
// after, because they are plumbing rather than the subject.
//
// Deliberately asks nothing personal -- no name, title, gender or date of
// birth. Whoever types this in is not the patient and not the clinician; they
// are the person who happens to be setting up a facility, and a hospital record
// has no use for their birthday. Personal details belong to the patient and
// doctor apps, where the person IS the record. The one person a hospital record
// may legitimately name is the proprietor, which is asked once, optionally, and
// only of the ownership categories that have one.
//
// The rest of the hospital (verification, location, clinics, specialties,
// features, hours, plan) is the HospitalOnboardingScreen this hands off to.
//
// Signing up flips `session` truthy, which makes AppNavigator swap the whole
// tree to the authenticated app before any navigation call made from here
// would take effect — so we can't navigate to HospitalOnboarding directly.
// Instead we set pendingHospitalOnboarding, which AppStack reads to open
// straight into HospitalOnboardingScreen once it mounts.
export function HospitalRegisterScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { setPendingHospitalOnboarding } = useAuth()

  // The facility
  const [hospitalName, setHospitalName] = useState('')
  const [ownership,    setOwnership]    = useState<string | null>(null)
  const [ownerName,    setOwnerName]    = useState('')
  const [ownerPhone,   setOwnerPhone]   = useState('')
  const [ownerEmail,   setOwnerEmail]   = useState('')

  // The account
  const [email,     setEmail]     = useState('')
  const [password,  setPassword]  = useState('')
  const [showPass,  setShowPass]  = useState(false)
  const [referral,  setReferral]  = useState('')
  const [agreed,    setAgreed]    = useState(false)

  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')

  function validate() {
    if (hospitalName.trim().length < 2) { setError('Enter the name of the hospital or clinic.'); return false }
    const badOwnership = ownershipProblem(ownership)
    if (badOwnership) { setError(badOwnership); return false }
    if (!email.trim())     { setError('Enter your work email.'); return false }
    const weak = passwordProblem(password)
    if (weak) { setError(weak); return false }
    if (!agreed) { setError('Please agree to the Terms of Service and Privacy Policy.'); return false }
    return true
  }

  async function handleSubmit() {
    setError('')
    if (!validate()) return
    setLoading(true)
    // Set BEFORE signUp, not after. signUp fires onAuthStateChange while we are
    // still awaiting it, which flips AppNavigator to <AppStack /> — and a
    // navigator only reads initialRouteName on its first mount. Setting the flag
    // after the await always lost the race, so hospital sign-ups landed on the
    // patient home tabs and the 8-step onboarding was unreachable.
    setPendingHospitalOnboarding(true)
    try {
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: {
          // users.full_name is NOT NULL and this flow asks for no person, so the
          // facility's name stands in. The admin can set their own name later in
          // their profile if they want one; nothing here needs it, and inventing
          // a placeholder like 'Admin' only puts a lie in the record.
          full_name: hospitalName.trim(),
          registered_via: 'hospital_onboarding',
          accepted_terms_at: new Date().toISOString(),
          // Carried on the auth user so the onboarding screen -- which mounts
          // fresh after the navigator swaps trees, with no params -- can prefill
          // what was already answered instead of asking twice.
          hospital_name: hospitalName.trim(),
          ownership,
          ...(ownerName.trim()  ? { owner_name:  ownerName.trim() }  : {}),
          ...(ownerPhone.trim() ? { owner_phone: ownerPhone.trim() } : {}),
          ...(ownerEmail.trim() ? { owner_email: ownerEmail.trim().toLowerCase() } : {}),
          ...(referral ? { referral_code: cleanReferral(referral) } : {}),
        } },
      })
      if (signUpErr) throw new Error(signUpErr.message)
      if (!signUpData.session) throw new Error('Account created — please check your email to confirm, then sign in.')

      haptics.success()
    } catch (e) {
      // Sign-up failed, so no app tree mounted — clear the flag or a later
      // successful sign-in would be diverted into hospital onboarding.
      setPendingHospitalOnboarding(false)
      haptics.error()
      setError(e instanceof Error ? e.message : 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Screen>
      <AppBar title="Create account" onBack={() => navigation.goBack()} />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Body keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
            <Text style={{ fontSize: 24, fontWeight: '800', letterSpacing: -0.6, color: t.q.ink }}>
              Register your hospital
            </Text>
            <Text style={{ fontSize: 13.5, lineHeight: 20, color: t.q.ink60, marginTop: 4 }}>
              Start with the facility. You become its admin; next you will add details,
              verification, location, clinics, hours and plan, then invite your team.
            </Text>
          </View>

          {!!error && <Notice tone="red">{error}</Notice>}

          <View style={{ paddingHorizontal: 16, gap: 14 }}>
            <Field
              label="Name of the hospital or clinic"
              value={hospitalName}
              onChangeText={setHospitalName}
              placeholder="e.g. St. Mary's Specialist Hospital"
              autoCapitalize="words"
              autoCorrect={false}
            />

            <View style={{ gap: 10 }}>
              <CardLabel>Who runs it?</CardLabel>
              {OWNERSHIP_GROUPS.map(group => (
                <View key={group} style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4,
                    textTransform: 'uppercase', color: t.q.ink60 }}>{group}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {OWNERSHIP_OPTIONS.filter(o => o.group === group).map(o => (
                      <Chip key={o.value} label={o.label} on={ownership === o.value}
                        onPress={() => setOwnership(o.value)} />
                    ))}
                  </View>
                </View>
              ))}
              {!!ownership && (() => {
                const hint = OWNERSHIP_OPTIONS.find(o => o.value === ownership)?.hint
                return hint
                  ? <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>{hint}</Text>
                  : null
              })()}
            </View>

            {/* Only for the categories that actually have a proprietor. A
                government hospital has none, and asking implies otherwise. */}
            {asksOwnerContact(ownership) && (
              <View style={{ gap: 10 }}>
                <CardLabel>Owner or proprietor (optional)</CardLabel>
                <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>
                  You can skip this and add it later. It is only used to reach whoever is
                  accountable for the facility.
                </Text>
                <Field label="Name" value={ownerName} onChangeText={setOwnerName}
                  placeholder="Full name" autoCapitalize="words" autoCorrect={false} />
                <Field label="Phone" value={ownerPhone} onChangeText={setOwnerPhone}
                  placeholder="0803 000 0000" keyboardType="phone-pad" />
                <Field label="Email" value={ownerEmail} onChangeText={setOwnerEmail}
                  placeholder="owner@example.com" keyboardType="email-address"
                  autoCapitalize="none" autoCorrect={false} />
              </View>
            )}
            <Field
              label="Work email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@hospital.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />


            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: t.q.ink70 }}>Password</Text>
              <PasswordInput value={password} onChangeText={setPassword} newPassword />
              <PasswordChecklist password={password} />
            </View>

            <Field
              label="Referral code (optional)"
              value={referral}
              onChangeText={v => setReferral(cleanReferral(v))}
              placeholder="If someone referred you"
              autoCapitalize="characters"
              autoCorrect={false}
            />

            <TermsCheckbox checked={agreed} onChange={setAgreed} />
          </View>
        </Body>

        <BottomBar>
          <Btn grow label="Continue to hospital setup" loading={loading} disabled={!agreed}
            onPress={handleSubmit} />
        </BottomBar>
      </KeyboardAvoidingView>
    </Screen>
  )
}
