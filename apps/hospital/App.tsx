import 'react-native-url-polyfill/auto'
import { useState } from 'react'
import React from 'react'
import * as Sentry from '@sentry/react-native'
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native'
import { navigationRef, flushPendingNavigation } from '@queue/shared/lib/navigation'
import { OfflineBanner } from '@queue/shared/components/ui/OfflineBanner'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { View, ActivityIndicator, TouchableOpacity } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { Ionicons } from '@expo/vector-icons'

import { ThemeProvider, useTheme } from '@queue/shared/contexts/ThemeContext'
import { useQueueFonts } from '@queue/shared/hooks/useQueueFonts'
import { AppLoading } from '@queue/shared/components/ui/AppLoading'
import { AlertProvider }           from '@queue/shared/contexts/AlertContext'
import { AuthProvider, useAuth }   from '@queue/shared/contexts/AuthContext'
import { LocationProvider }        from '@queue/shared/contexts/LocationContext'
import { useDeviceRegistration }   from '@queue/shared/hooks/useDeviceRegistration'
import { usePushNotifications }    from '@queue/shared/hooks/usePushNotifications'

import { SplashScreen } from '@queue/shared/screens/SplashScreen'

import { HospitalAuthScreen }       from './screens/HospitalAuthScreen'
import { HospitalRegisterScreen }   from './screens/HospitalRegisterScreen'
import { HospitalOnboardingScreen } from './screens/onboarding/HospitalOnboardingScreen'

import { AdminDashboardScreen }    from './screens/admin/AdminDashboardScreen'
import { FrontDeskQueueScreen }    from './screens/frontdesk/FrontDeskQueueScreen'
import { FrontDeskProfileScreen }  from './screens/frontdesk/FrontDeskProfileScreen'
import { WalkInBookingScreen }     from './screens/staff/WalkInBookingScreen'
import { BookForPatientScreen }   from './screens/staff/BookForPatientScreen'
import { StaffAppointmentsScreen } from './screens/staff/StaffAppointmentsScreen'
import { StaffMoreScreen }         from './screens/staff/StaffMoreScreen'
import { StaffAnalyticsScreen }    from './screens/staff/StaffAnalyticsScreen'
import { StaffManagementScreen }   from './screens/staff/StaffManagementScreen'
import { HospitalSettingsScreen }  from './screens/staff/HospitalSettingsScreen'
import { HospitalClinicsScreen }       from './screens/staff/HospitalClinicsScreen'
import { HospitalClinicDetailScreen }  from './screens/staff/HospitalClinicDetailScreen'
import { LabOrdersScreen } from './screens/staff/LabOrdersScreen'
import { HospitalServicesScreen }      from './screens/staff/HospitalServicesScreen'
import { HospitalScheduleScreen }      from './screens/staff/HospitalScheduleScreen'
import { PatientsScreen } from './screens/staff/PatientsScreen'
import { VirtualCareScreen } from './screens/staff/VirtualCareScreen'
import { AmbulanceRequestsScreen }     from './screens/staff/AmbulanceRequestsScreen'
import { AmbulanceAlertsScreen }       from './screens/staff/AmbulanceAlertsScreen'
import { RequestAmbulanceScreen } from './screens/staff/RequestAmbulanceScreen'
import { StatusBar } from 'expo-status-bar'
import { NoAccessScreen } from '@queue/shared/components/NoAccessScreen'
import { HospitalMessagesScreen } from './screens/staff/HospitalMessagesScreen'
import { StaffShiftsScreen } from './screens/staff/StaffShiftsScreen'
import { BedsScreen } from './screens/staff/BedsScreen'
import { BedSpacePrompt } from './components/BedSpacePrompt'
import { ChatScreen } from '@queue/shared/screens/ChatScreen'
import { QTabBar } from '@queue/shared/components/q'

const AuthStack   = createNativeStackNavigator()
const StaffTab    = createBottomTabNavigator()
const StaffStackN = createNativeStackNavigator()
const OnboardStk  = createNativeStackNavigator()

function TabIcon({ name, color, size }: any) {
  return <Ionicons name={name} color={color} size={size ?? 22} />
}

function HospitalAuthStack() {
  const { theme: t } = useTheme()
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      {/* Staff sign in through HospitalAuthScreen, which passes surface 'hospital'. The
          shared patient LoginScreen used to be registered here too, unreachable and
          pinned to the 'patient' surface -- had anything ever routed to it, it would
          have rejected every staff account it was meant to sign in. */}
      <AuthStack.Screen name="HospitalAuth"     component={HospitalAuthScreen} />
      <AuthStack.Screen name="HospitalRegister" component={HospitalRegisterScreen} />
    </AuthStack.Navigator>
  )
}

function StaffTabs() {
  return (
    <StaffTab.Navigator
      // Same custom bar as the patient app: the selected tab is marked by a
      // rule on its own top edge, which the default bar cannot draw.
      tabBar={props => <QTabBar {...props} />}
      screenOptions={{ headerShown: false }}>
      <StaffTab.Screen name="AdminDashboard"    component={AdminDashboardScreen}    options={{ tabBarLabel: 'Home' }} />
      <StaffTab.Screen name="FrontDeskQueue"    component={FrontDeskQueueScreen}    options={{ tabBarLabel: 'Queue' }} />
      <StaffTab.Screen name="WalkInBooking"     component={WalkInBookingScreen}     options={{ tabBarLabel: 'Walk-in' }} />
      <StaffTab.Screen name="StaffAppointments" component={StaffAppointmentsScreen} options={{ tabBarLabel: 'Appointments' }} />
      <StaffTab.Screen name="StaffMore"         component={StaffMoreScreen}         options={{ tabBarLabel: 'More' }} />
    </StaffTab.Navigator>
  )
}

function StaffStack() {
  const { theme: t } = useTheme()
  return (
    <StaffStackN.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      // v4 screens sit on the canvas, not under a teal header, so the status-bar
      // icons follow the palette rather than being pinned light.
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      <StaffStackN.Screen name="StaffTabs"          component={StaffTabs} />
      <StaffStackN.Screen name="FrontDeskProfile"   component={FrontDeskProfileScreen as any} />
      <StaffStackN.Screen name="HospitalMessages"   component={HospitalMessagesScreen as any} />
      <StaffStackN.Screen name="StaffShifts"        component={StaffShiftsScreen as any} />
      <StaffStackN.Screen name="Chat"               component={ChatScreen as any} />
      <StaffStackN.Screen name="StaffAnalytics"     component={StaffAnalyticsScreen   as any} />
      <StaffStackN.Screen name="StaffManagement"    component={StaffManagementScreen  as any} />
      <StaffStackN.Screen name="HospitalSettings"   component={HospitalSettingsScreen as any} />
      <StaffStackN.Screen name="HospitalClinics"       component={HospitalClinicsScreen as any} />
      <StaffStackN.Screen name="HospitalClinicDetail"  component={HospitalClinicDetailScreen as any} />
      <StaffStackN.Screen name="HospitalServices"      component={HospitalServicesScreen as any} />
      <StaffStackN.Screen name="LabOrders"             component={LabOrdersScreen as any} />
      <StaffStackN.Screen name="HospitalSchedule"      component={HospitalScheduleScreen as any} />
      <StaffStackN.Screen name="AmbulanceRequests"     component={AmbulanceRequestsScreen as any} />
      <StaffStackN.Screen name="Beds"                  component={BedsScreen as any} />
      <StaffStackN.Screen name="Patients"              component={PatientsScreen as any} />
      <StaffStackN.Screen name="BookForPatient"        component={BookForPatientScreen as any} />
      <StaffStackN.Screen name="VirtualCare"           component={VirtualCareScreen as any} />
      <StaffStackN.Screen name="AmbulanceAlerts"       component={AmbulanceAlertsScreen as any} />
      <StaffStackN.Screen name="RequestAmbulance"      component={RequestAmbulanceScreen as any} />
      <StaffStackN.Screen name="HospitalOnboarding" component={HospitalOnboardingScreen as any} />
    </StaffStackN.Navigator>
  )
}

// A freshly registered hospital owner has no staff row yet -- that only exists once
// onboarding creates the hospital. Without this stack they land on the no-access
// screen immediately after signing up, which is where registration used to dead-end.
function HospitalOnboardingStack() {
  const { theme: t } = useTheme()
  return (
    <OnboardStk.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      screenListeners={{ focus: () => StatusBar.setStyle(t.isDark ? 'light' : 'dark', true) }}>
      <OnboardStk.Screen name="HospitalOnboarding" component={HospitalOnboardingScreen as any} />
    </OnboardStk.Navigator>
  )
}

function AppNavigator() {
  const [splashDone, setSplashDone] = useState(false)
  const { session, loading, user, staffProfile, crewProfile, pendingHospitalOnboarding, signOut } = useAuth()
  const { theme: t } = useTheme()
  usePushNotifications(user?.id)
  useDeviceRegistration(user?.id, 'hospital')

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
    // Two ways to be mid-registration. pendingHospitalOnboarding is the in-session flag
    // HospitalRegisterScreen sets before signUp. registered_via is written into the auth
    // user's metadata at sign-up and therefore survives a restart -- without checking it,
    // anyone who registered and then closed the app before finishing was permanently
    // locked out, with no way back in.
    const registeredForHospital =
      (session.user?.user_metadata as Record<string, unknown> | undefined)?.registered_via
        === 'hospital_onboarding'
    const needsHospitalOnboarding = !staffProfile && (pendingHospitalOnboarding || registeredForHospital)

    // Ambulance crew carry a staffProfile with role 'ambulance_crew'. They belong in
    // Queue Ambulance, so they must not fall through into the staff dashboard here.
    const isCrew = staffProfile?.role === 'ambulance_crew' || !!crewProfile

    let content: React.ReactElement
    if (needsHospitalOnboarding) {
      content = <HospitalOnboardingStack />
    } else if (staffProfile && !isCrew) {
      content = <StaffStack />
    } else {
      content = (
        <NoAccessScreen title="No hospital access on this account"
          body="Queue Hospital is for hospital staff. Doctors should use Queue Doctor, ambulance crews Queue Ambulance, and patients the Queue app."
          onSignOut={() => { void signOut() }} />
      )
    }
    // The bed-space prompt decides for itself whether this account is the
    // emergency desk and whether the count is due; it renders nothing otherwise.
    return <SafeAreaProvider>{content}<OfflineBanner /><BedSpacePrompt /></SafeAreaProvider>
  }

  if (!splashDone) {
    return <SafeAreaProvider><SplashScreen
          onGetStarted={() => setSplashDone(true)}
          onSignIn={() => setSplashDone(true)}
          tagline="RUN YOUR HOSPITAL, NOT YOUR QUEUE"
          highlights={['Manage the queue', 'Book walk-ins', 'See your numbers']}
          primaryLabel="Sign in"
          showSecondary={false}
        /></SafeAreaProvider>
  }

  return <SafeAreaProvider><HospitalAuthStack /><OfflineBanner /></SafeAreaProvider>
}

// React Navigation paints its own scene background behind every screen, and with no
// theme passed it uses DefaultTheme -- a light grey. Screens that paint their own
// background hid it; the ShellScroll ones did not, so the doctor dashboard showed dark
// cards floating on a light grey page. Feeding the app palette to the navigator fixes it
// for every screen at once rather than per-screen.
function ThemedNav({ children }: { children: React.ReactNode }) {
  const { theme: t } = useTheme()
  // Was pinned to DarkTheme. The hospital app defaults to the LIGHT palette
  // now, and a dark navigator theme under light screens shows as a dark flash
  // on every push and a dark gap behind the scene.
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
    <ThemeProvider app="hospital" defaultMode="light">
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
