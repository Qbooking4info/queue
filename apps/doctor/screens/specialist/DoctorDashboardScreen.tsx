import { useCallback, useState } from 'react'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { haptics } from '@queue/shared/lib/haptics'
import { View, RefreshControl, Pressable } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useFocusEffect } from '@react-navigation/native'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { supabase } from '@queue/shared/lib/supabase'
import { todayLocalDate } from '@queue/shared/lib/format'
import { DECIDABLE_APPROVAL, APPROVABLE_STATUSES } from '@queue/shared/lib/approval'
import { SkeletonCard } from '@queue/shared/components/ui/Skeleton'
import {
  Screen, AppBar, Body, Card, Row, Hair, SectionHead, DayBar,
  Seg, Btn, BottomBar, Initials, Mono, Notice, NUMS,
} from '@queue/shared/components/q'
import {
  getMyDoctorStats, setMyAvailability, ringPatient, getHospitalHours,
  type DoctorAvailability, type DayHours,
} from '@queue/shared/lib/api'
import { useUnreadMessages } from '@queue/shared/hooks/useUnreadMessages'
import { useOpenLocumJobs } from '@queue/shared/hooks/useOpenLocumJobs'
import { compareQueueEntries } from '@queue/shared/lib/queueOrder'
import { sessionOverrunMinutes } from '@queue/shared/lib/sessionPace'

// Next patient in today's queue: emergencies first, then whoever is checked in, then by position.
interface NextPatient {
  id: string; patient_name: string | null; reason: string | null; urgency: string | null
  status: string; start_time: string; queue_position: number | null; type: string
}
const WAITING = ['pending', 'confirmed', 'checked_in']
const rank = (a: NextPatient) => (a.urgency === 'emergency' ? 0 : 10) + (a.status === 'checked_in' ? 0 : 5)

interface Props { navigation: any }

export function DoctorDashboardScreen({ navigation }: Props) {
  const { theme: t, duty, setDuty } = useTheme()
  const { user, doctorProfile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [todayCount, setTodayCount] = useState(0)
  const [pendingDirect, setPendingDirect] = useState(0)
  const [pendingReferrals, setPendingReferrals] = useState(0)
  const [avgConsultSecs, setAvgConsultSecs] = useState<number | null>(null)
  const [hours, setHours] = useState<DayHours[] | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  // Duty lives in the theme context, not here: it re-colours the whole app and
  // is shown by the banner above every screen, so a second copy on this one
  // could disagree with what the doctor is being told everywhere else.
  const availability = duty
  const [next, setNext] = useState<NextPatient | null>(null)
  const [waitingCount, setWaitingCount] = useState(0)
  const [ringing, setRinging] = useState(false)
  const unread = useUnreadMessages('doctor')
  const openJobs = useOpenLocumJobs(true)

  useFocusEffect(useCallback(() => {
    let cancelled = false
    async function load() {
      if (!refreshing) setLoading(true)
      const today = todayLocalDate()

      const queries = [
        supabase.from('appointments').select('*', { count: 'exact', head: true })
          .eq('doctor_user_id', user?.id ?? '').eq('status', 'pending').eq('approval_status', 'pending_review'),
      ]
      if (doctorProfile) {
        queries.push(
          supabase.from('appointments').select('*', { count: 'exact', head: true })
            .eq('doctor_id', doctorProfile.doctorId).eq('appointment_date', today).neq('status', 'cancelled'),
          // Referrals addressed to this doctor that the receiving hospital has
          // not decided yet -- the Inbox tab's own figure, shown here so Home
          // says what is waiting without opening it.
          // The status filter matters as much as the approval one: a referral
          // the patient cancelled, or one the nightly sweep marked no_show,
          // keeps its undecided approval_status. Without it this badge counted
          // referrals that had already died and the Inbox it points at showed
          // nothing.
          supabase.from('appointments').select('*', { count: 'exact', head: true })
            .eq('doctor_id', doctorProfile.doctorId).eq('booking_mode', 'referral')
            .eq('approval_status', DECIDABLE_APPROVAL)
            .in('status', APPROVABLE_STATUSES),
        )
      }

      const [results, stats, availRes, queueRes, hrs] = await Promise.all([
        Promise.all(queries),
        doctorProfile ? getMyDoctorStats() : Promise.resolve(null),
        doctorProfile ? supabase.from('doctors').select('availability_status').eq('id', doctorProfile.doctorId).maybeSingle() : Promise.resolve({ data: null }),
        doctorProfile ? supabase.rpc('get_doctor_queue', { p_doctor_id: doctorProfile.doctorId, p_date: today, p_today: today }) : Promise.resolve({ data: [] }),
        doctorProfile ? getHospitalHours(doctorProfile.hospitalId).catch(() => null) : Promise.resolve(null),
      ])
      const waiting = (((queueRes as any).data ?? []) as NextPatient[]).filter(a => WAITING.includes(a.status))
        .sort((a, b) => rank(a) - rank(b) || compareQueueEntries(a, b))
      if (cancelled) return
      setPendingDirect(results[0].count ?? 0)
      setTodayCount(doctorProfile ? (results[1]?.count ?? 0) : 0)
      setPendingReferrals(doctorProfile ? (results[2]?.count ?? 0) : 0)
      setAvgConsultSecs(stats?.avgConsultSecs ?? null)
      setHours(hrs)
      const av = (availRes as any).data?.availability_status
      if (av === 'on_duty' || av === 'on_break' || av === 'off_duty') setDuty(av)
      setWaitingCount(waiting.length)
      setNext(waiting[0] ?? null)
      setLoading(false)
      setRefreshing(false)
    }
    load()
    return () => { cancelled = true }
  }, [user?.id, doctorProfile, reloadTick]))

  async function changeAvailability(v: DoctorAvailability) {
    const prev = availability
    // Optimistic, because the whole app re-colours on this and a round trip's
    // worth of delay on a tap reads as a dropped tap. Rolled back on failure so
    // the colour never outlives the state it is reporting.
    setDuty(v)
    const err = await setMyAvailability(v)
    if (err) { haptics.error(); setDuty(prev); Alert.alert('Availability', err) }
    else haptics.success()
  }

  async function callIn() {
    if (!next) return
    setRinging(true)
    const { error } = await ringPatient(next.id)
    setRinging(false)
    if (error) { haptics.error(); Alert.alert('Could not ring the patient', error) }
    else { haptics.success(); Alert.alert('Patient called', `${next.patient_name ?? 'The patient'} is being rung now.`) }
  }

  const name = doctorProfile?.fullName ?? user?.full_name ?? 'Doctor'
  const displayName = /^dr\b/i.test(name) ? name : `Dr ${name}`
  const hospitalName = doctorProfile
    ? doctorProfile.linkedHospitals.find(h => h.hospitalId === doctorProfile.hospitalId)?.hospitalName ?? null
    : null
  const today_ = hours?.find(h => h.day === new Date().getDay())
  const canCall = availability === 'on_duty' && !!next

  return (
    <Screen>
      <AppBar>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 10, paddingVertical: 12 }}>
          <Initials name={name} uri={user?.avatar_url} size={44} tint="#7C2D12" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700', letterSpacing: -0.27, color: t.q.ink }}>
              {displayName}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: t.q.ink60 }}>
              {hospitalName ?? 'Direct bookings only'}
            </Text>
          </View>
          <Btn label="Profile" variant="secondary" small onPress={() => navigation.navigate('SpecialistProfile')} />
        </View>
      </AppBar>

      {/* The session bar is the active hospital's opening hours. A hospital that
          has not set hours gets no bar rather than an invented 08:00-18:00 day. */}
      {today_ && !today_.closed && (
        <DayBar label="Session" opensAt={today_.open.slice(0, 5)} closesAt={today_.close.slice(0, 5)}
          overMinutes={sessionOverrunMinutes({
            closesAt: today_.close.slice(0, 5),
            avgConsultSecs: avgConsultSecs,
            waiting: waitingCount,
          })} />
      )}

      {loading && !next && todayCount === 0 ? (
        <View style={{ paddingHorizontal: 16, gap: 12 }}><SkeletonCard /><SkeletonCard /></View>
      ) : (
        <Body refreshControl={
          <RefreshControl refreshing={refreshing} tintColor={t.q.primary} colors={[t.q.primary]}
            onRefresh={() => { setRefreshing(true); setReloadTick(n => n + 1) }} />
        }>
          {doctorProfile && (
            <View style={{ paddingTop: 2 }}>
              {/* Three states, not a switch: "on a break" is a real value in
                  `doctors.availability_status` and the front desk schedules
                  around it, so collapsing it into on/off would lose it. */}
              <Seg<DoctorAvailability>
                value={availability} onChange={changeAvailability} filled
                options={[
                  { key: 'on_duty', label: 'On duty' },
                  { key: 'on_break', label: 'On a break' },
                  { key: 'off_duty', label: 'Off duty' },
                ]} />
              <Text style={{ fontSize: 12, lineHeight: 17, color: t.q.ink60, marginTop: 4, marginHorizontal: 20 }}>
                {availability === 'on_duty' ? 'Patients are being assigned to you.'
                  : availability === 'on_break' ? 'The front desk can see you are away from your room.'
                  : 'No new patients will be assigned to you.'}
              </Text>
            </View>
          )}

          <SectionHead title="Today at a glance" action="Analytics"
            onAction={() => navigation.navigate('DoctorAnalytics')} />
          <GlanceCard
            todayCount={todayCount}
            waitingCount={waitingCount}
            pendingDirect={pendingDirect}
            avgConsultSecs={avgConsultSecs}
            onQueue={doctorProfile ? () => navigation.navigate('Queue') : undefined}
            onRequests={() => navigation.navigate('Appointments')}
            onAnalytics={() => navigation.navigate('DoctorAnalytics')} />

          {(next != null || pendingReferrals > 0) && (
            <>
              <SectionHead title="Needs you now" />
              <Card>
                {next && (
                  <Row
                    icon={next.urgency === 'emergency' ? 'alert-circle' : 'person-outline'}
                    iconTone={next.urgency === 'emergency' ? 'red' : 'teal'}
                    number={next.queue_position ?? undefined}
                    title={next.patient_name ?? 'Patient'}
                    sub={[
                      next.urgency === 'emergency' ? 'Brought forward as an emergency' : null,
                      next.reason,
                      next.start_time ? next.start_time.slice(0, 5) : null,
                    ].filter(Boolean).join(' · ') || 'Next in your queue'}
                    titleColor={next.urgency === 'emergency' ? t.q.red : undefined}
                    chevron
                    onPress={() => navigation.navigate('PatientConsult', { appointmentId: next.id })} />
                )}
                {pendingReferrals > 0 && (
                  <>
                    {next && <Hair />}
                    <Row
                      icon="file-tray-outline" iconTone="amber"
                      title={`${pendingReferrals} referral${pendingReferrals === 1 ? '' : 's'} addressed to you`}
                      sub="Still waiting on the hospital's decision"
                      right={<Mono size={13} weight="700" color={t.q.amber}>{pendingReferrals}</Mono>}
                      chevron
                      onPress={() => navigation.navigate('ReferralInbox')} />
                  </>
                )}
              </Card>
            </>
          )}

          {!doctorProfile && (
            <View>
              <Notice tone="teal" icon="information-circle-outline">
                You are not linked to a hospital yet, so there is no queue here. You can still take direct
                video consults and home visits — turn those on in Settings & fees, or give your Doctor ID
                to a hospital admin to be added to their queue.
              </Notice>
              <View style={{ paddingHorizontal: 16 }}>
                <Btn label="View your Doctor ID" variant="secondary" icon="qr-code-outline"
                  onPress={() => navigation.navigate('Hospitals')} />
              </View>
            </View>
          )}

          <SectionHead title="Quick actions" />
          <Card>
            {/* First, because it is the one a doctor reaches for away from a
                consult. The follow-up button on the consult screen needs an
                appointment to hang off, which is no help when a patient
                telephones or a ward round ends with "see her next week". */}
            <Row icon="calendar-number-outline" title="Book a patient in"
              sub="Secure a date using their Patient ID"
              chevron onPress={() => navigation.navigate('BookForPatient')} />
            <Hair />
            <Row icon="chatbubble-outline" title="Chat consults"
              sub={unread > 0 ? `${unread} unread from your patients` : 'Patients and your hospitals'}
              pill={unread > 0 ? String(unread) : undefined} pillTone="red"
              chevron onPress={() => navigation.navigate('Messages')} />
            <Hair />
            {/* The Doctor ID rides along with the count, as the handoff draws
                it: it is the one string a doctor gets asked to read out to a
                hospital admin, and making them open a screen to find it was a
                small, daily, avoidable annoyance. */}
            <Row icon="business-outline" title="Hospitals & Doctor ID"
              sub={doctorProfile
                ? [`${doctorProfile.linkedHospitals.length} linked`, user?.doctor_code].filter(Boolean).join(' · ')
                : 'Link yourself to a hospital'}
              chevron onPress={() => navigation.navigate('Hospitals')} />
            <Hair />
            <Row icon="briefcase-outline" title="Locum board"
              sub={openJobs > 0 ? `${openJobs} open shift${openJobs === 1 ? '' : 's'} near you` : 'Shifts and posts'}
              pill={openJobs > 0 ? String(openJobs) : undefined} pillTone="teal"
              chevron onPress={() => navigation.navigate('LocumBoard')} />
            <Hair />
            <Row icon="trending-up-outline" title="My analytics" sub="Visits, wait times, show-up"
              chevron onPress={() => navigation.navigate('DoctorAnalytics')} />
            <Hair />
            <Row icon="options-outline" title="Settings & fees" sub="Availability, fees, virtual care"
              chevron onPress={() => navigation.navigate('Settings')} />
          </Card>
        </Body>
      )}

      {doctorProfile && (
        <BottomBar meta={<>
          <Mono size={12} weight="600" color={t.q.primary}>
            {next ? (next.patient_name ?? 'Patient') : 'Nobody waiting'}
          </Mono>
          <Text style={{ marginHorizontal: 7, color: t.q.ink60 }}>·</Text>
          <Mono size={12} weight="600">{waitingCount} waiting</Mono>
        </>}>
          <Btn grow label="Open queue" onPress={() => navigation.navigate('Queue')} />
          {canCall && (
            <Btn label="Call in" variant="secondary" icon="megaphone-outline" loading={ringing} onPress={callIn} />
          )}
        </BottomBar>
      )}
    </Screen>
  )
}

/**
 * "Today at a glance".
 *
 * Replaces a <Card><StatStrip>…</StatStrip></Card>, which drew a tile inside a
 * tile: StatStrip supplies its own Card, so wrapping it in another produced two
 * borders, two radii and a 16px inset ring of dead surface. Same mistake the
 * `flat` prop on <Journey> exists to prevent.
 *
 * It also gives the three figures a hierarchy they did not have. Three equal
 * columns divided by hairlines say all three matter equally, and they do not:
 * a doctor opening this screen wants to know how many people they are seeing
 * today and how many are waiting right now. That is the headline. Pending
 * requests and average consult length are reference numbers, so they sit
 * underneath at a smaller size, and the eye reaches them second.
 *
 * The lead figure deliberately pairs the day's total with the live waiting
 * count, because neither answers the question alone: "14 today" with nobody
 * waiting is a finished morning, and "14 today" with 9 waiting is a room full
 * of people.
 */
function GlanceCard({ todayCount, waitingCount, pendingDirect, avgConsultSecs,
  onQueue, onRequests, onAnalytics }: {
  todayCount: number
  waitingCount: number
  pendingDirect: number
  avgConsultSecs: number | null
  onQueue?: () => void
  onRequests: () => void
  onAnalytics: () => void
}) {
  const { theme: t } = useTheme()
  const q = t.q
  const waiting = waitingCount > 0

  return (
    <Card>
      {/* Headline. Pressable only when there is a queue to open. */}
      <Pressable
        onPress={onQueue}
        accessibilityRole={onQueue ? 'button' : undefined}
        accessibilityLabel={onQueue
          ? `Patients today: ${todayCount}. ${waiting ? `${waitingCount} waiting now` : 'Nobody waiting'}`
          : undefined}
        style={({ pressed }) => [{ padding: 16 }, pressed && onQueue && { opacity: 0.6 }]}>
        <Text style={{ fontSize: 11.5, fontWeight: '700', letterSpacing: 0.58,
          textTransform: 'uppercase', color: q.ink60 }}>
          Patients today
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 6 }}>
          <Text style={[{ fontSize: 40, fontWeight: '800', letterSpacing: -1.4, lineHeight: 44, color: q.ink }, NUMS]}>
            {todayCount}
          </Text>
          {/* The live state, set against the day's total rather than beside it
              as another equal figure. Teal when the room is full, because that
              is the number the doctor acts on; muted when it is not. */}
          <View style={{ flexDirection: 'row', alignItems: 'baseline', marginLeft: 10 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, marginRight: 6,
              alignSelf: 'center', backgroundColor: waiting ? q.primary : q.line }} />
            {waiting ? (
              <>
                <Text style={[{ fontSize: 15, fontWeight: '700', color: q.primary }, NUMS]}>
                  {waitingCount}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '600', color: q.ink60, marginLeft: 4 }}>
                  waiting now
                </Text>
              </>
            ) : (
              // Not "0 waiting" — two zeros side by side read as a glitch, and
              // an empty room is a state, not a count.
              <Text style={{ fontSize: 13, fontWeight: '600', color: q.ink60 }}>
                Nobody waiting
              </Text>
            )}
          </View>
        </View>
      </Pressable>

      <Hair inset={0} />

      {/* Reference figures. Still tappable, still legible, but plainly second. */}
      <View style={{ flexDirection: 'row' }}>
        <GlanceFigure
          label="Pending requests"
          value={String(pendingDirect)}
          note="Video & home visits"
          tone={pendingDirect > 0 ? q.amber : undefined}
          onPress={onRequests} />
        <View style={{ width: 1, backgroundColor: q.line }} />
        <GlanceFigure
          label="Avg consult"
          // A muted dash rather than a 0, so an empty figure does not read as a
          // real measurement of zero.
          value={avgConsultSecs == null ? '—' : String(Math.round(avgConsultSecs / 60))}
          unit={avgConsultSecs == null ? undefined : 'min'}
          note={avgConsultSecs == null ? 'No consults yet' : 'All time'}
          onPress={onAnalytics} />
      </View>
    </Card>
  )
}

function GlanceFigure({ label, value, unit, note, tone, onPress }: {
  label: string
  value: string
  unit?: string
  note: string
  tone?: string
  onPress: () => void
}) {
  const { theme: t } = useTheme()
  const q = t.q
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}${unit ? ' ' + unit : ''}. ${note}`}
      style={({ pressed }) => [{ flex: 1, minWidth: 0, paddingHorizontal: 16, paddingVertical: 13 },
        pressed && { opacity: 0.6 }]}>
      <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '600', color: q.ink60 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 3 }}>
        <Text style={[{ fontSize: 19, fontWeight: '700', letterSpacing: -0.3, color: tone ?? q.ink }, NUMS]}>
          {value}
        </Text>
        {!!unit && (
          <Text style={{ fontSize: 11.5, fontWeight: '600', color: q.ink60, marginLeft: 3 }}>{unit}</Text>
        )}
      </View>
      <Text numberOfLines={1} style={{ fontSize: 11.5, lineHeight: 15, color: q.ink60, marginTop: 2 }}>{note}</Text>
    </Pressable>
  )
}
