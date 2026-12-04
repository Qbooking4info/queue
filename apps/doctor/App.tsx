import 'react-native-url-polyfill/auto'
import { useState } from 'react'
import React from 'react'
import * as Sentry from '@sentry/react-native'
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native'
import { navigationRef, flushPendingNavigation } from '@queue/shared/lib/navigation'
import { OfflineBanner } from '@queue/shared/components/ui/OfflineBanner'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { View, ActivityIndicator } from 'react-native'

import { ThemeProvider, useTheme, V4_PALETTES } from '@queue/shared/contexts/ThemeContext'
import { DutyBar } from './components/DutyBar'
import { useQueueFonts } from '@queue/shared/hooks/useQueueFonts'
import { AppLoading } from '@queue/shared/components/ui/AppLoading'
import { AlertProvider }           from '@queue/shared/contexts/AlertContext'
import { AuthProvider, useAuth, REGISTERED_VIA_DOCTOR } from '@queue/shared/contexts/AuthContext'
import { LocationProvider }        from '@queue/shared/contexts/LocationContext'
import { useDeviceRegistration }   from '@queue/shared/hooks/useDeviceRegistration'
import { usePushNotifications }    from '@queue/shared/hooks/usePushNotifications'

import { SplashScreen } from '@queue/shared/screens/SplashScreen'
import { LoginScreen }  from '@queue/shared/screens/LoginScreen'
import { ConsultationPlanScreen } from '@queue/shared/screens/ConsultationPlanScreen'
import { CarePlanComposeScreen } from '@queue/shared/screens/CarePlanComposeScreen'
import { LocumBoardScreen } from './screens/specialist/LocumBoardScreen'
import { LocumPostScreen } from './screens/specialist/LocumPostScreen'
import { LocumJobScreen } from './screens/specialist/LocumJobScreen'
import { DoctorAnalyticsScreen } from './screens/specialist/DoctorAnalyticsScreen'
import { RequestAmbulanceScreen } from './screens/specialist/RequestAmbulanceScreen'

import { DoctorRegisterScreen }   from './screens/DoctorRegisterScreen'
import { DoctorOnboardingScreen } from './screens/DoctorOnboardingScreen'

import { DoctorDashboardScreen }    from './screens/specialist/DoctorDashboardScreen'
import { SpecialistQueueScreen }    from './screens/specialist/SpecialistQueueScreen'
import { DoctorAppointmentsScreen } from './screens/specialist/DoctorAppointmentsScreen'
import { SpecialistProfileScreen }  from './screens/specialist/SpecialistProfileScreen'
import { PatientConsultScreen }     from './screens/specialist/PatientConsultScreen'
import { ReferPatientScreen }       from './screens/specialist/ReferPatientScreen'
import { DoctorHospitalsScreen }    from './screens/specialist/DoctorHospitalsScreen'
import { DoctorSettingsScreen }     from './screens/specialist/DoctorSettingsScreen'
import { DoctorMessagesScreen }     from './screens/specialist/DoctorMessagesScreen'
import { ChatScreen }               from '@queue/shared/screens/ChatScreen'
import { StatusBar } from 'expo-status-bar'
import { useUnreadMessages } from '@queue/shared/hooks/useUnreadMessages'
import { NoAccessScreen } from '@queue/shared/components/NoAccessScreen'
import { QTabBar } from '@queue/shared/components/q'
import { ReferralInboxScreen } from './screens/specialist/ReferralInboxScreen'
import { PatientDetailsScreen } from './screens/specialist/PatientDetailsScreen'
import { BookForPatientScreen }        from './screens/specialist/BookForPatientScreen'
import { usePendingReferrals } from '@queue/shared/hooks/usePendingReferrals'

// react-native-agora is a native module Expo Go cannot load, so the call screen is
// lazy-loaded -- importing it eagerly would break the whole app under Expo Go, not
// just the call screen.
const DoctorVideoCallScreenLazy = React.lazy(() =>
  import('./screens/specialist/DoctorVideoCallScreen').then(m => ({ default: m.DoctorVideoCallScreen }))
)
function DoctorVideoCallScreen(props: any) {
  return (
    <React.Suspense fallback={<View style={{ flex: 1, backgroundColor: '#050d09' }} />}>
      <DoctorVideoCallScreenLazy {...props} />
    </React.Suspense>
  )
}

const AuthStack   = createNativeStackNavigator()
const DocTab      = createBottomTabNavigator()
const DocStack    = createNativeStackNavigator()
const OnboardStk  = createNativeStackNavigator()

// LoginScreen is shared with the other three apps, so the doctor-specific bits (which
// surface signIn() validates against, and which route the "Create account" link goes to)
// are passed as params. Without the surface, it defaulted to 'patient' and signIn turned
// every doctor away from their own app; without registerRoute it pushed 'Register', a
// route only the patient app defines, so the link silently did nothing.
const LOGIN_PARAMS = {
  surface:        'doctor' as const,
  registerRoute:  'DoctorRegister',
  tagline:        'Your clinic, wherever you are',
  subtitle:       'Sign in to your doctor account',
  registerPrompt: 'New to Queue? ',
  registerCta:    'Create a doctor account',
}

function DoctorAuthStack({ initialRouteName }: { initialRouteName: string }) {
  const { theme: t } = useTheme()
  return (
    <AuthStack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      <AuthStack.Screen name="Login"          component={LoginScreen} initialParams={LOGIN_PARAMS} />
      <AuthStack.Screen name="DoctorRegister" component={DoctorRegisterScreen} />
    </AuthStack.Navigator>
  )
}

// A doctor who has signed up but isn't linked to a hospital yet has no `doctors` row and
// so no doctorProfile -- see DoctorOnboardingScreen for why that gap is structural.
function DoctorOnboardingStack() {
  const { theme: t } = useTheme()
  return (
    <OnboardStk.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      // v4 screens sit on the canvas, not under a teal header, so the status-bar
      // icons follow the palette rather than being pinned light.
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      <OnboardStk.Screen name="DoctorOnboarding" component={DoctorOnboardingScreen} />
    </OnboardStk.Navigator>
  )
}

function SpecialistTabs() {
  const unread = useUnreadMessages('doctor')
  const { doctorProfile } = useAuth()
  // Badge on Inbox: referrals sent to this doctor that nobody has answered.
  const pendingReferrals = usePendingReferrals(doctorProfile?.doctorId ?? null)
  return (
    <DocTab.Navigator
      // Same custom bar as the other apps: the selected tab is marked by a rule
      // on its own top edge, which the default bar cannot draw.
      tabBar={props => <QTabBar {...props} />}
      screenOptions={{ headerShown: false }}>
      <DocTab.Screen name="Dashboard"    component={DoctorDashboardScreen}    options={{ tabBarLabel: 'Home' }} />
      <DocTab.Screen name="Queue"        component={SpecialistQueueScreen}    options={{ tabBarLabel: 'Queue' }} />
      <DocTab.Screen name="ReferralInbox" component={ReferralInboxScreen as any}
        options={{ tabBarLabel: 'Inbox', tabBarBadge: pendingReferrals > 0 ? pendingReferrals : undefined }} />
      <DocTab.Screen name="Appointments" component={DoctorAppointmentsScreen} options={{ tabBarLabel: 'Schedule' }} />
      <DocTab.Screen name="Messages"     component={DoctorMessagesScreen}
        options={{ tabBarLabel: 'Messages', tabBarBadge: unread > 0 ? '' : undefined }} />
    </DocTab.Navigator>
  )
}

function SpecialistStack() {
  const { theme: t } = useTheme()
  return (
    <DocStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      // v4 screens sit on the canvas, not under a teal header, so the status-bar
      // icons follow the palette rather than being pinned light.
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      <DocStack.Screen name="SpecialistTabs"  component={SpecialistTabs} />
      <DocStack.Screen name="Hospitals"       component={DoctorHospitalsScreen as any} />
      <DocStack.Screen name="Settings"        component={DoctorSettingsScreen  as any} />
      <DocStack.Screen name="PatientConsult"  component={PatientConsultScreen  as any} />
      <DocStack.Screen name="Chat"            component={ChatScreen            as any} />
      <DocStack.Screen name="ReferPatient"    component={ReferPatientScreen    as any} />
      <DocStack.Screen name="DoctorVideoCall" component={DoctorVideoCallScreen as any} options={{ animation: 'fade', gestureEnabled: false }} />
      {/* No longer a tab -- reached from the avatar in the top bar. */}
      <DocStack.Screen name="SpecialistProfile" component={SpecialistProfileScreen as any} />
      <DocStack.Screen name="ConsultationPlan" component={ConsultationPlanScreen as any} />
      <DocStack.Screen name="CarePlanCompose" component={CarePlanComposeScreen as any} />
      <DocStack.Screen name="LocumPost"  component={LocumPostScreen as any} />
      <DocStack.Screen name="LocumJob"   component={LocumJobScreen as any} />
      <DocStack.Screen name="DoctorAnalytics" component={DoctorAnalyticsScreen as any} />
      <DocStack.Screen name="RequestAmbulance" component={RequestAmbulanceScreen as any} />
      {/* Off the tab bar in the v4 design, which spends its five cells on the
          clinic session. Reached from Home and from Profile. */}
      <DocStack.Screen name="LocumBoard"      component={LocumBoardScreen as any} />
      <DocStack.Screen name="PatientDetails"  component={PatientDetailsScreen as any} />
      <DocStack.Screen name="BookForPatient"  component={BookForPatientScreen as any} />
    </DocStack.Navigator>
  )
}

function AppNavigator() {
  const [splashDone, setSplashDone] = useState(false)
  // Which auth screen to open on. A navigator only reads initialRouteName on its first
  // mount, and this navigator doesn't mount until splashDone flips -- so the splash's
  // "Create an account" button can set it on the way through.
  const [authRoute,  setAuthRoute]  = useState('Login')
  const { session, loading, user, doctorProfile, pendingDoctorOnboarding, signOut } = useAuth()
  const { theme: t } = useTheme()
  usePushNotifications(user?.id)
  useDeviceRegistration(user?.id, 'doctor')

  if (loading) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: t.canvasBg, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.accent} size="large" />
        </View>
      </SafeAreaProvider>
    )
  }

  if (session) {
    // Two ways to be mid-registration. pendingDoctorOnboarding is the in-session flag
    // DoctorRegisterScreen sets before signUp; registered_via is written into the auth
    // user's metadata at sign-up and so survives a restart -- without checking it, a
    // doctor who registered and then closed the app before an admin linked them was
    // permanently locked out, with no way back in.
    const registeredAsDoctor =
      (session.user?.user_metadata as Record<string, unknown> | undefined)?.registered_via
        === REGISTERED_VIA_DOCTOR
    const needsDoctorOnboarding = !doctorProfile && (pendingDoctorOnboarding || registeredAsDoctor)

    // This app is only ever the doctor's. A staff or crew account signing in here has
    // no stack to land on, so say which app they want rather than showing an empty one.
    const content = doctorProfile ? <SpecialistStack /> : needsDoctorOnboarding ? <DoctorOnboardingStack /> : (
      <NoAccessScreen title="This account is not a doctor"
        body="Queue Doctor is for doctors running consultations. Hospital staff should use Queue Hospital, ambulance crews Queue Ambulance, and patients the Queue app."
        onSignOut={() => { void signOut() }} />
    )
    return <SafeAreaProvider><DutyBar />{content}<OfflineBanner /></SafeAreaProvider>
  }

  if (!splashDone) {
    return <SafeAreaProvider><SplashScreen
          onGetStarted={() => { setAuthRoute('Login'); setSplashDone(true) }}
          onSignIn={() => { setAuthRoute('DoctorRegister'); setSplashDone(true) }}
          tagline="YOUR CLINIC, WHEREVER YOU ARE"
          highlights={['Run your queue', 'Consult by video', 'Refer and prescribe']}
          primaryLabel="Sign in"
          secondaryLabel="Create an account"
        /></SafeAreaProvider>
  }

  return <SafeAreaProvider><DoctorAuthStack initialRouteName={authRoute} /><OfflineBanner /></SafeAreaProvider>
}

// React Navigation paints its own scene background behind every screen, and with no
// theme passed it uses DefaultTheme -- a light grey. Screens that paint their own
// background hid it; the ShellScroll ones did not, so the doctor dashboard showed dark
// cards floating on a light grey page. Feeding the app palette to the navigator fixes it
// for every screen at once rather than per-screen.
function ThemedNav({ children }: { children: React.ReactNode }) {
  const { theme: t } = useTheme()
  // The doctor app defaults to the DARK palette, but the doctor can switch to
  // light -- so the navigator theme follows the palette rather than being
  // pinned, or a light palette shows a dark flash on every push.
  const base = t.isDark ? DarkTheme : DefaultTheme
  const navTheme = {
    ...base,
    dark: t.isDark,
    colors: {
      ...base.colors,
      background: t.canvasBg,
      card:       t.cardBg,
      text:       t.textPrimary,
      border:     t.cardBorder,
      primary:    t.accent,
    },
  }
  return (
    <NavigationContainer ref={navigationRef} onReady={flushPendingNavigation} theme={navTheme}>
      {children}
    </NavigationContainer>
  )
}

function App() {
  const fontsReady = useQueueFonts()
  // The brand ground plus a delayed spinner, never a blank page: this used to
  // `return null`, which on web is a white screen until the font loader gives
  // up and reads as a crash.
  if (!fontsReady) return <AppLoading />
  return (
    <ThemeProvider palettes={V4_PALETTES} defaultMode="dark" dutyPalettes>
      <AlertProvider>
        <AuthProvider>
          <LocationProvider>
            <ThemedNav>
              <AppNavigator />
            </ThemedNav>
          </LocationProvider>
        </AuthProvider>
      </AlertProvider>
    </ThemeProvider>
  )
}

export default Sentry.wrap(App)
