import { signInWithGoogle } from '../lib/googleAuth'
import { haptics } from '../lib/haptics'
import { useState, useEffect } from 'react'
import { View, ScrollView, KeyboardAvoidingView } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { Alert } from '../contexts/AlertContext'
import { useTheme } from '../contexts/ThemeContext'
import { useAuth }  from '../contexts/AuthContext'
import type { AuthSurface } from '../contexts/AuthContext'
import { requestPasswordReset } from '../lib/password-reset'
import {
  Field, Notice, Btn,
  EntryScreen, EntryHeader, EntryCard, EntryFooterLink,
} from '../components/q'
// The entry card is pinned to the light palette (see EntryCard), so the few
// colours set inline inside it are read off `paper` directly rather than off
// `useTheme()`, which on a dark phone would hand back near-white ink.
import { paper } from '../theme/queueTokens'
import { PasswordInput } from '../components/ui/PasswordField'

// Every app mounts this same screen, so the bits that differ per app are read off
// route params (set with `initialParams` where the screen is registered) rather than
// hardcoded to the patient app's values:
//
//   surface       -- which door signIn() should treat this as; wrong-app accounts are
//                    rejected against it. Defaults to 'patient'.
//   registerRoute -- route name the "Create account" link pushes. Pass null in apps
//                    with no self-registration (ambulance crew are provisioned by
//                    their fleet) to hide the link entirely -- it used to point at
//                    'Register', a route only the patient app defines, so in every
//                    other app the tap silently did nothing.
export interface LoginScreenParams {
  surface?:        AuthSurface
  registerRoute?:  string | null
  tagline?:        string
  title?:          string
  subtitle?:       string
  registerPrompt?: string
  registerCta?:    string
}

interface Props { navigation: any; route?: { params?: LoginScreenParams } }

export function LoginScreen({ navigation, route }: Props) {
  const p = route?.params ?? {}
  const surface: AuthSurface = p.surface ?? 'patient'
  const [googleBusy, setGoogleBusy] = useState(false)
  async function handleGoogle() {
    haptics.tap(); setGoogleBusy(true); setError('')
    const err = await signInWithGoogle()
    setGoogleBusy(false)
    if (err) setError(err)
  }
  // `undefined` means "not specified" -> patient default; explicit null means "no
  // registration in this app". Both are falsy, so they can't be collapsed with ??.
  const registerRoute = p.registerRoute === undefined ? 'Register' : p.registerRoute

  const { theme: t }        = useTheme()
  const { signIn }          = useAuth()
  const [email, setEmail]   = useState('')
  const [pass,  setPass]    = useState('')
  const [error, setError]   = useState('')
  useEffect(() => { if (error) haptics.error() }, [error])
  const [busy,  setBusy]    = useState(false)

  async function handleForgotPassword() {
    if (!email.trim()) { Alert.alert('Enter your email address first, then tap Forgot password.'); return }
    const result = await requestPasswordReset(email)
    if (!result.ok) { Alert.alert('Could not send reset email', result.error); return }
    Alert.alert('Check your email', 'If an account exists for that address, a password reset link has been sent.')
  }

  async function handleLogin() {
    if (!email.trim() || !pass) { setError('Enter your email and password.'); return }
    setBusy(true); setError('')
    const err = await signIn(email.trim().toLowerCase(), pass, surface)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <EntryScreen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* `Body` is not used here: it paints `q.bg`, which would cover the teal.
            A bare ScrollView keeps the ground showing through. */}
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 28 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          <EntryHeader tagline={p.tagline ?? 'Book, pay and hold your place before you arrive.'} compact />

          {/* Everything inside the card renders on the light palette -- see
              EntryCard. That is what lets Field, PasswordInput and Btn be used
              unchanged on a white card inside a screen that may be dark. */}
          <EntryCard style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }}>
            <View style={{ gap: 14 }}>
              {/* Deliberately "Email", not "Phone or email". signIn() ends at
                  supabase.auth.signInWithPassword({ email, password }), which
                  has no phone path, so a phone number typed here could only
                  ever come back as a failed sign-in with no clue why. Asking
                  for the thing that works beats offering one that doesn't --
                  "Forgot password" below already says "email address". If
                  phone sign-in is wanted it is real work (Supabase phone auth,
                  or a phone -> email lookup), not a label. */}
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '600', color: paper.q.ink70 }}>Password</Text>
                <PasswordInput value={pass} onChangeText={setPass} onSubmitEditing={handleLogin} />
              </View>

              <View style={{ alignItems: 'flex-end', marginTop: -4 }}>
                <Btn label="Forgot password?" variant="ghost" small onPress={handleForgotPassword} />
              </View>

              {!!error && <Notice tone="red">{error}</Notice>}

              <Btn grow label="Sign in" loading={busy} onPress={handleLogin} />

              {/* Google is for patients only -- staff, doctor and crew accounts
                  come from invites, so offering it there is an invitation to
                  create an account that cannot sign in anywhere. */}
              {surface === 'patient' && (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: paper.q.line }} />
                    <Text style={{ fontSize: 12, color: paper.q.ink60 }}>or</Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: paper.q.line }} />
                  </View>
                  <Btn
                    label={googleBusy ? 'Opening Google…' : 'Continue with Google'}
                    variant="secondary"
                    icon="logo-google"
                    loading={googleBusy}
                    onPress={handleGoogle}
                  />
                </>
              )}
            </View>
          </EntryCard>

          {!!registerRoute && (
            <EntryFooterLink
              prompt={(p.registerPrompt ?? 'New to Queue?').trim()}
              cta={p.registerCta ?? 'Create an account'}
              onPress={() => navigation.navigate(registerRoute)}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </EntryScreen>
  )
}
