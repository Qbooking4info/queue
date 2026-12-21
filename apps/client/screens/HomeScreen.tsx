import { useState, useCallback, useEffect } from 'react'
import { View, Pressable, RefreshControl } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useFocusEffect } from '@react-navigation/native'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { useLocation, distanceKm } from '@queue/shared/contexts/LocationContext'
import {
  getHospitals, getNextAppointment, getActiveQueueAppointment, countUpcomingAppointments,
  getQueuePositionBounds, getCompletedAppointments,
} from '@queue/shared/lib/api'
import { supabase } from '@queue/shared/lib/supabase'
import { toDisplayHospital } from '@queue/shared/lib/adapters'
import { haptics } from '@queue/shared/lib/haptics'
import { readCache, writeCache } from '@queue/shared/lib/cache'
import { formatWait, isWaitStale, formatQueueStanding, formatUnassignedStanding } from '@queue/shared/lib/waitTime'
import { todayLocalDate } from '@queue/shared/lib/format'
import { isAwaitingDecision } from '@queue/shared/lib/approval'
import { appointmentPill } from '@queue/shared/lib/appointmentPill'
import { getCarePlanSummary, type CarePlanSummary } from '@queue/shared/lib/carePlanSummary'
import { loadPlans, promptsFor, appointmentPrompts, type Prompt } from '@queue/shared/lib/carePlanDue'
import { FloatingPrompts } from '@queue/shared/components/care'
import { SkeletonCard } from '@queue/shared/components/ui/Skeleton'
import { Ionicons } from '@expo/vector-icons'
import { QueueMark } from '@queue/shared/components/ui/QueueMark'
import {
  Screen, AppBar, Body, Card, CardLabel, CardActions, CardAction, SectionHead,
  Row, Hair, Btn, SearchField, IconBtn, Initials, Empty, Pill, Mono,
  VisitMeta, QueueStrip,
  PriorityTile, PriorityCarousel, PriorityAvatar,
  type PillTone,
} from '@queue/shared/components/q'
import type { AppointmentWithRelations } from '@queue/shared/lib/api'
import type { DisplayHospital } from '@queue/shared/components/hospital/HospitalCard'

/**
 * Status pill wording and tone, matching the handoff's Appointments screen.
 *
 * `paid` is passed in rather than read off the appointment: payment lives in
 * its own table, so an appointment row alone cannot tell paid from unpaid.
 * Undefined means "not known yet", which must not render as "Pay to hold" --
 * telling a patient who has paid that they have not is the worse error.
 */
function statusPill(a: AppointmentWithRelations, paid?: boolean): { label: string; tone: PillTone; solid?: boolean } {
  // Was a second, subtly different copy of the Appointments screen's ladder,
  // with the same ordering fault: `paid === false` sat above `completed`, so a
  // closed booking with no payment row read "Pay to hold". Both screens now
  // share one vocabulary -- see lib/appointmentPill.ts for the ordering and
  // why outcomes outrank requests.
  return appointmentPill(
    {
      status: a.status,
      approval_status: (a as any).approval_status,
      appointment_date: a.appointment_date,
    },
    paid,
    todayLocalDate(),
  )
}

function dayLabel(iso: string) {
  if (iso === todayLocalDate()) return 'Today'
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' })
}

// The handoff prints an arrival WINDOW ("12:00-14:00"). Appointments carry a
// single start_time and no end, so this prints the one time we actually have
// rather than inventing a window the front desk would not honour.
function startTime(a: AppointmentWithRelations) {
  return a.start_time ? a.start_time.slice(0, 5) : null
}

function formatDistance(km?: number, city?: string | null) {
  if (km == null) return city ?? 'Nearby'
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`
}

interface Props { navigation: any }

export function HomeScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { user } = useAuth() as any
  const { coords } = useLocation()
  const [hospitals, setHospitals] = useState<(DisplayHospital & { distanceKm?: number })[]>([])
  const [nextAppt, setNextAppt] = useState<AppointmentWithRelations | null>(null)
  /** Everything still to come, this card's visit included. See the card below. */
  const [upcomingCount, setUpcomingCount] = useState(0)
  const [activeAppt, setActiveAppt] = useState<AppointmentWithRelations | null>(null)
  const [virtualDoctors, setVirtualDoctors] = useState<number | null>(null)
  const [results, setResults] = useState<any[]>([])
  const [unread, setUnread] = useState(0)
  const [ahead, setAhead] = useState<number | null>(null)
  const [wait, setWait] = useState<number | null>(null)
  // The rest of what the queue endpoint already returns. The tile is now the
  // patient's whole queue status, so it reads every figure the Live queue
  // screen reads rather than two of them.
  const [nowServing, setNowServing] = useState<number | null>(null)
  // No doctor assigned yet: the tile shows the range instead of one number.
  const [unassigned, setUnassigned] = useState(false)
  const [minPosition, setMinPosition] = useState<number | null>(null)
  const [maxPosition, setMaxPosition] = useState<number | null>(null)
  const [doctorsAvailable, setDoctorsAvailable] = useState<number | null>(null)
  const [emergencies, setEmergencies] = useState<number | null>(null)
  const [asOf, setAsOf] = useState<string | null>(null)
  const [carePlan, setCarePlan] = useState<CarePlanSummary | null>(null)
  /**
   * What the app is asking the patient for right now -- a dose to tick, a
   * reading to enter, an appointment to confirm -- shown as a card floating
   * over this screen rather than only as a notification.
   *
   * Loaded alongside everything else on this screen and never blocking it: a
   * care-plan failure must not cost the patient their queue position tile, so
   * the prompt list resolves to empty rather than throwing.
   */
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [paid, setPaid] = useState<boolean | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const [raw, appt, active, upcoming, docs, plan] = await Promise.all([
        getHospitals(),
        user ? getNextAppointment(user.id) : Promise.resolve(null),
        user ? getActiveQueueAppointment(user.id) : Promise.resolve(null),
        user ? countUpcomingAppointments(user.id) : Promise.resolve(0),
        supabase.from('doctors').select('id', { count: 'exact', head: true }).eq('accepts_virtual', true).eq('is_active', true),
        // Second page of the priority carousel. It resolves to null rather than
        // throwing, so a care-plan outage cannot take the patient's own
        // appointment off the screen with it.
        user ? getCarePlanSummary() : Promise.resolve(null),
      ])
      const mapped = raw.map(h => {
        const dh = toDisplayHospital(h) as DisplayHospital & { distanceKm?: number }
        if (coords && h.latitude != null && h.longitude != null) {
          dh.distanceKm = distanceKm(coords, { latitude: h.latitude, longitude: h.longitude })
        }
        return dh
      }).sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
      setHospitals(mapped)
      setNextAppt(appt)
      setActiveAppt(active)
      setUpcomingCount(upcoming)
      setVirtualDoctors(docs.count ?? null)
      setCarePlan(plan)
      writeCache(user?.id, 'home', {
        hospitals: mapped, nextAppt: appt, activeAppt: active, upcomingCount: upcoming,
        virtualDoctors: docs.count ?? null, carePlan: plan,
      })

      // The floating prompt's queue: care-plan occurrences whose time has come
      // and gone unticked, then appointments inside the reminder window that
      // have not been answered. Tasks first -- they take one tap -- and the
      // appointment question after, since it is the one that can wait.
      if (user) {
        try {
          const { plans, times, logs } = await loadPlans()
          const tasks = promptsFor(plans, times, logs)
          const appts = await appointmentPrompts(user.id)
          setPrompts([...tasks, ...appts])
        } catch {
          // A prompt that cannot be built is a prompt that is not shown. It
          // must never be the reason this screen fails.
          setPrompts([])
        }
      }

      if (user) {
        const { count } = await supabase.from('notifications').select('*', { count: 'exact', head: true })
          .eq('user_id', user.id).eq('is_read', false)
        setUnread(count ?? 0)
        // The handoff's second card is "Lab results available". There is no
        // lab-results table yet (see docs/repair/ISSUES.md), so this card shows
        // what the record actually holds -- the diagnosis and notes a doctor
        // wrote at a completed visit -- and says so in its own label. Nothing
        // here invents a result the patient could act on.
        const done = await getCompletedAppointments(user.id)
        setResults((done ?? []).filter((a: any) => a.diagnosis || a.doctor_notes).slice(0, 2))
      }

      // Paid-ness of the visit on the card. One row, one query.
      const forPill = active ?? appt
      if (forPill) {
        const { data: pay } = await supabase.from('payments')
          .select('id').eq('appointment_id', forPill.id).limit(1).maybeSingle()
        setPaid(!!pay)
      } else {
        setPaid(undefined)
      }

      // Live queue figures for the card. Only meaningful once checked in.
      if (active) {
        const b = await getQueuePositionBounds(active.id)
        if (b.ok) {
          setAhead(b.aheadOfYou); setWait(b.estimatedWait)
          setNowServing(b.nowServing)
          setEmergencies(b.emergenciesAhead); setAsOf(b.asOf)
          setUnassigned(b.unassigned); setMinPosition(b.minPosition)
          setMaxPosition(b.maxPosition); setDoctorsAvailable(b.doctorsAvailable)
        }
      } else {
        setAhead(null); setWait(null)
        setNowServing(null); setEmergencies(null); setAsOf(null)
      }
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [user, coords])

  // Paint the last good copy immediately, then refresh over it.
  useEffect(() => {
    readCache<any>(user?.id, 'home').then(c => {
      if (!c) return
      setHospitals(h => h.length ? h : c.hospitals ?? [])
      setNextAppt(a => a ?? c.nextAppt ?? null)
      setUpcomingCount(n => n || c.upcomingCount || 0)
      setActiveAppt(a => a ?? c.activeAppt ?? null)
      setVirtualDoctors(v => v ?? c.virtualDoctors ?? null)
      setCarePlan(p => p ?? c.carePlan ?? null)
      setLoading(false)
    })
  }, [user?.id])

  useFocusEffect(useCallback(() => { load() }, [load]))

  async function onRefresh() { setRefreshing(true); await load(); setRefreshing(false) }

  // Trimmed first word of the stored name. Falls back to the whole string when
  // there is no space, which is what a single-word name should do.
  const firstName = user?.full_name?.trim().split(/\s+/)[0] ?? ''

  const visit = activeAppt ?? nextAppt

  /**
   * "1 of 3" on each tile.
   *
   * Counted from the same conditions that decide whether each page renders, so
   * the badge cannot disagree with the dots. A badge is the only evidence on a
   * still screenshot that there is anything to swipe to, which is the whole
   * answer to the old objection that nobody swiped -- so one page gets no badge
   * at all rather than a misleading "1 of 1".
   */
  const pages = [true, !!visit, !!carePlan].filter(Boolean).length
  const pageBadge = (slot: number) => {
    if (pages < 2) return undefined
    // Which page this is, once the ones before it that did not render are
    // discounted.
    const before = [true, !!visit, !!carePlan].slice(0, slot).filter(Boolean).length
    return `${before + 1} of ${pages}`
  }
  const inQueue = !!activeAppt
  const pill = visit ? statusPill(visit, paid) : null
  const waitText = formatWait(wait)
  const withDoctor = visit?.status === 'in_progress'
  const virtual = visit?.type === 'virtual'
  const stale = isWaitStale(asOf)
  // formatWait returns a sentence ("About 20-25 min"). The queue strip wants
  // the band alone, so it can sit after the standing as "3 ahead · 20-25 min",
  // which is how the handoff writes it.
  const waitBand = waitText?.replace(/^About\s*/, '') ?? null

  // The queue in words, which is where the explanation for a number that moved
  // belongs: a bare position is the thing that makes a legitimate reorder look
  // like a purchased jump.
  const standing = unassigned
    ? (formatUnassignedStanding(minPosition, maxPosition, doctorsAvailable)
        ?? 'Waiting for a doctor to be assigned')
    : formatQueueStanding(ahead, emergencies)

  // "11–21" for the hero figure while no doctor is assigned.
  const positionRange = unassigned && minPosition != null && maxPosition != null
    ? (minPosition === maxPosition ? String(minPosition) : `${minPosition}–${maxPosition}`)
    : null

  /**
   * The line beside the two numbers in the queue strip.
   *
   * Compact by default -- "3 ahead · 20-25 min" -- because it shares a row with
   * two 26px figures and a chevron. The stale case is the exception and gets the
   * whole sentence: a number that has quietly stopped moving is the one thing
   * here a patient could be misled by, and that is worth the extra two lines.
   */
  const stripNote = stale
    ? 'These figures stopped updating. Treat them as older than they look.'
    : [standing.replace(/\.$/, ''), waitBand].filter(Boolean).join(' · ')
  const queueNote = withDoctor
    ? 'It is your turn. Go to the consulting room.'
    : virtual
      ? 'Your doctor has started the call. Join from here.'
      : stale
        ? 'These figures stopped updating. They are the last ones your phone received, so treat them as older than they look.'
        : standing.endsWith('…')
          ? standing
          : `${standing}.${emergencies ? ' Your number kept its place in the ordinary queue.' : ''}`

  /**
   * What the patient still has to do before this visit. The last arm is the one
   * that matters most often: arriving before the slot is allowed, and the front
   * desk can put an early patient into today's queue, so the tile says so
   * rather than letting them assume they have to wait for the hour.
   */
  const upcomingNote = paid === false
    ? 'This booking is not paid. Unpaid bookings are released, so pay to keep your arrival window.'
    : visit && isAwaitingDecision(visit)
      ? 'The hospital is still reviewing this booking. You will be told as soon as it is approved.'
      : 'Show your queue pass at the front desk when you arrive. Coming earlier than your slot is fine — the desk can put you in today’s queue.'

  /** Has this patient used Queue before? Drives the empty-state wording. */
  const returning = results.length > 0 || !!carePlan || upcomingCount > 0

  return (
    <Screen>
      <AppBar>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 10, paddingVertical: 12 }}>
          {/* The avatar is the ONLY route to Profile now that the fourth tab is
              My Records -- and from Profile to the wallet, dependents, insurance
              and sign-out. It is a 44px target and says where it goes. */}
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            accessibilityRole="button" accessibilityLabel="Your profile and account settings"
            style={({ pressed }) => pressed ? { transform: [{ scale: 0.97 }] } : null}>
            <Initials name={user?.full_name} uri={user?.avatar_url} size={52} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            {/* First name only. "Hi, Adaeze Chinwendu Okonkwo-Adeyemi" truncates
                to nothing useful, and a greeting is the one place a full legal
                name is never what you want. */}
            <Text numberOfLines={1} style={{ fontSize: 20, fontWeight: '700', letterSpacing: -0.3, color: t.q.ink }}>
              {firstName ? `Hi, ${firstName}` : 'Your account'}
            </Text>
            {/* The patient's own ID, labelled and monospaced. It is labelled
                because this is the number they are asked to give a caregiver, a
                dependent or a doctor to share care progress with, so it has to
                be recognisable as an ID rather than look like a reference the
                app generated for itself. */}
            {!!user?.patient_code ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                <Text style={{ fontSize: 13, color: t.q.ink60 }}>Patient ID ·</Text>
                <Mono size={13} weight="600" color={t.q.ink60}>{user.patient_code}</Mono>
              </View>
            ) : (
              <Text style={{ fontSize: 13, color: t.q.ink60 }}>Your health hub</Text>
            )}
          </View>
          {/* The mark earns its place here: this is the only screen with no
              title bar naming the app, and on a phone full of health apps the
              home screen should say which one this is. Decorative, so it is
              hidden from the screen reader -- the app name is already the
              accessibility label of the window. */}
          <QueueMark size={30} style={{ marginRight: 2 }} />
          <IconBtn name="notifications-outline" label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            badge={unread > 0} onPress={() => navigation.navigate('Notifications')} />
        </View>
      </AppBar>

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        <SearchField placeholder="Search doctor, specialty or clinic…" onPress={() => navigation.navigate('Search')} />

        {/* The SOS row sits directly under the search, where the handoff puts
            it. It used to be a card most of the way down the page, below the
            hospital list -- which is the wrong place for the one control on
            this screen that is only ever reached in a hurry. */}
        <Pressable
          onPress={() => { haptics.heavy(); navigation.navigate('Sos') }}
          accessibilityRole="button"
          accessibilityLabel="Emergency. Send an SOS."
          style={({ pressed }) => [{
            flexDirection: 'row', alignItems: 'center', gap: 10,
            marginHorizontal: 16, marginTop: 12,
            minHeight: 52, borderRadius: 14,
            paddingLeft: 12, paddingRight: 8,
            backgroundColor: t.q.redBg,
            borderWidth: 1, borderColor: `${t.q.red}24`,
          }, pressed && { transform: [{ scale: t.brand.motion.pressScale }] }]}>
          <Ionicons name="medkit-outline" size={22} color={t.q.red} />
          <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: t.q.red }}>
            Emergency? Send an SOS
          </Text>
          {/* A filled chip rather than another tinted one: this is the action,
              and `redFill` is the one red that carries white (5.48:1). */}
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 6,
            minHeight: 36, paddingHorizontal: 12, borderRadius: 10,
            backgroundColor: t.q.redFill,
          }}>
            <Ionicons name="call-outline" size={15} color="#FFFFFF" />
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>SOS</Text>
          </View>
        </Pressable>

        <View style={{ height: 12 }} />

        {/* What the patient is in the middle of -- and the other things that
            slot has to reach.

            Back on the mark's dark teal, and back in a carousel. Two reasons,
            both from using it:

            1. On a scrolling page of white cards the one thing most people open
               the app for read as no more important than the hospital list
               below it. The teal tile is the only saturated surface on the
               screen, which is the point.
            2. One tile meant one job. With an appointment occupying it there was
               no quick way to book another -- and a patient can now hold
               several, so "I already have one" is no longer a reason not to
               offer it.

            The pages each still have their own route elsewhere on the screen,
            so the carousel adds reach and removes nothing. See the note at the
            top of q/PriorityTile.tsx for why that matters. */}
        {loading && !visit ? (
          <View style={{ marginHorizontal: 16 }}><SkeletonCard /></View>
        ) : (
          <PriorityCarousel label="Your appointment, booking and care">
            {/* ── Page: the visit, or the first booking ──────────────────── */}
            {visit ? (
              <PriorityTile
                label={inQueue ? (withDoctor ? 'With the doctor now' : 'In the queue') : 'Upcoming appointment'}
                badge={pageBadge(0)}
                leading={<PriorityAvatar name={visit.doctor?.full_name ?? 'Queue'} />}
                title={visit.doctor?.full_name ?? 'Doctor assigned on arrival'}
                sub={[visit.doctor?.specialty?.name, visit.hospital?.name].filter(Boolean).join(' · ') || 'Your visit'}
                pill={pill ? { label: pill.label, urgent: pill.tone === 'amber' || pill.tone === 'red' } : undefined}
                meta={[dayLabel(visit.appointment_date), startTime(visit), visit.booking_ref]}
                /* The queue numbers, as the tile's own figures rather than the
                   white card's QueueStrip. `withDoctor` has no position to show
                   -- the patient is in the room, not in the line -- so it falls
                   back to the note, which says that in words instead of
                   printing a number that no longer means anything. */
                figures={inQueue && !withDoctor && !virtual
                  ? [
                      { label: unassigned && positionRange ? 'You will be' : 'You are',
                        value: visit.queue_position ?? positionRange ?? '—', hero: true },
                      { label: 'Now serving', value: nowServing ?? '—', accent: true,
                        note: unassigned ? 'no doctor assigned yet' : 'someone else' },
                    ]
                  : undefined}
                note={inQueue && (withDoctor || virtual) ? queueNote : (!inQueue ? upcomingNote : stripNote)}
                noteIcon={paid === false ? 'card-outline' : isAwaitingDecision(visit) ? 'time-outline' : undefined}
                actions={
                  virtual && withDoctor
                    ? [
                        { label: 'Join the call', onPress: () => navigation.navigate('VideoCall', { appointmentId: visit.id, doctorName: visit.doctor?.full_name ?? 'your doctor' }) },
                        { label: 'Details', onPress: () => navigation.navigate('AppointmentDetail', { appointment: visit }) },
                      ]
                    : inQueue
                      ? [
                          { label: 'Live queue', onPress: () => navigation.navigate('LiveQueue', { appointmentId: visit.id }) },
                          { label: 'Queue pass', onPress: () => navigation.navigate('QueuePass', { appointmentId: visit.id }) },
                        ]
                      : [
                          { label: 'View booking', onPress: () => navigation.navigate('AppointmentDetail', { appointment: visit }) },
                          { label: 'Queue pass', onPress: () => navigation.navigate('QueuePass', { appointmentId: visit.id }) },
                        ]
                }
                onPress={() => navigation.navigate('AppointmentDetail', { appointment: visit })}
              />
            ) : (
              <PriorityTile
                label="Your next step"
                badge={pageBadge(0)}
                /* "First visit" to somebody with past results or a care plan
                   is plainly wrong, and tells them the app has lost their
                   history. Nothing is booked either way -- only the wording
                   changes. */
                title={returning ? 'Book your next visit' : 'Book your first visit'}
                sub="Find a hospital near you, see a doctor from home, or browse by specialty."
                note={returning
                  ? 'Your appointment and queue number appear here once you book.'
                  : 'Your appointment, queue number and care plan all appear here once you have one.'}
                actions={[
                  { label: 'Book a visit', onPress: () => navigation.navigate('BookType') },
                  { label: 'See a doctor online', onPress: () => navigation.navigate('VirtualCare') },
                ]}
              />
            )}

            {/* ── Page: book another ─────────────────────────────────────────
                Only when something is already booked: with nothing booked,
                page one IS the booking page and this would be the same card
                twice. */}
            {!!visit && (
              <PriorityTile
                label="Book another"
                badge={pageBadge(1)}
                title={upcomingCount > 1 ? `${upcomingCount} visits booked` : 'Need another visit?'}
                sub="A second appointment does not replace this one — different day, different clinic, or a different hospital entirely."
                figures={upcomingCount > 0
                  ? [{ label: 'Upcoming', value: upcomingCount, note: upcomingCount === 1 ? 'this one' : 'including this one' }]
                  : undefined}
                note="You can hold up to five at once."
                noteIcon="calendar-outline"
                actions={[
                  { label: 'Book a visit', onPress: () => navigation.navigate('BookType') },
                  { label: 'See a doctor online', onPress: () => navigation.navigate('VirtualCare') },
                ]}
              />
            )}

            {/* ── Page: the care plan ─────────────────────────────────────── */}
            {!!carePlan && (
              <PriorityTile
                label={carePlan.own ? 'Your own goal' : 'Your care plan'}
                badge={pageBadge(2)}
                title={carePlan.title}
                sub={carePlan.from ?? 'A goal you set yourself'}
                meta={carePlan.planCount > 1 ? [`1 of ${carePlan.planCount} plans`] : undefined}
                figures={carePlan.due > 0
                  ? [
                      { label: 'Done today', value: `${carePlan.done}/${carePlan.due}`, hero: true },
                      ...(carePlan.percent != null
                        ? [{ label: 'Overall', value: carePlan.percent, unit: '%' } as const]
                        : []),
                    ]
                  : carePlan.percent != null
                    ? [{ label: 'Overall', value: carePlan.percent, unit: '%', hero: true }]
                    : undefined}
                note={
                  carePlan.due === 0 ? 'Nothing due today.'
                    : carePlan.done >= carePlan.due ? 'All done today.'
                    : carePlan.nextTask ? `Next up: ${carePlan.nextTask}`
                    : 'Something is still due today.'
                }
                noteIcon={carePlan.due > 0 && carePlan.done < carePlan.due ? 'ellipse-outline' : 'checkmark-done-outline'}
                actions={[
                  { label: 'Open the plan', onPress: () => navigation.navigate('CarePlans') },
                  { label: 'Track vitals', onPress: () => navigation.navigate('TrackVitals') },
                ]}
                onPress={() => navigation.navigate('CarePlans')}
              />
            )}
          </PriorityCarousel>
        )}

        {failed && (
          <View style={{ marginTop: 12 }}>
            <Card pad style={{ backgroundColor: t.q.redBg, borderColor: 'transparent' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ flex: 1, fontSize: 13, color: t.q.ink }}>Couldn&apos;t load everything.</Text>
                <Btn label="Try again" variant="secondary" small onPress={load} />
              </View>
            </Card>
          </View>
        )}

        {/* "For you" -- the handoff's section for things the patient is being
            nudged to do. The care plan lives here now rather than on a tile of
            its own: it is a real reason to open the app, but never a reason to
            displace the visit they have booked.

            The section is only drawn when there is something in it. An empty
            "For you" card reads as a promise the app failed to keep. */}
        {!!carePlan && (
          <>
            <SectionHead calm title="For you" />
            <Card>
              <Row
                icon={carePlan.due > 0 && carePlan.done < carePlan.due ? 'ellipse-outline' : 'checkmark-done-outline'}
                iconTone={carePlan.due === 0 || carePlan.done >= carePlan.due ? 'green' : 'amber'}
                title={carePlan.title}
                sub={
                  carePlan.due === 0 ? 'Nothing due today'
                    : carePlan.done >= carePlan.due ? 'All done today'
                    : carePlan.nextTask
                      ? `Next up: ${carePlan.nextTask}`
                      : `${carePlan.due - carePlan.done} of ${carePlan.due} still to do today`
                }
                pill={
                  carePlan.due === 0 ? undefined
                    : carePlan.done >= carePlan.due ? 'Done'
                    : `${carePlan.due - carePlan.done} to go`
                }
                pillTone={carePlan.done >= carePlan.due ? 'green' : 'amber'}
                chevron
                onPress={() => navigation.navigate('CarePlans')}
              />
              <CardActions>
                <CardAction first label="Tick off today" onPress={() => navigation.navigate('CarePlans')} />
                {/* The daily-consistency graph. It is reached from here as well
                    as from Care plans, because "how am I doing" is a different
                    question from "what is due now" and the patient asks it at
                    a different moment. */}
                <CardAction label="See progress" onPress={() => navigation.navigate('CareProgress')} />
              </CardActions>
            </Card>
          </>
        )}

        {results.length > 0 && (
          <>
            <View style={{ height: 12 }} />
            <Card>
              <View style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 4 }}>
                <CardLabel>From your last visits</CardLabel>
              </View>
              {results.map((a, i) => (
                <View key={a.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon="flask-outline"
                    title={a.diagnosis ?? 'Consultation notes'}
                    sub={[a.doctor?.full_name, new Date(a.appointment_date + 'T00:00:00').toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}
                    pill="Reviewed" pillTone="green"
                    chevron
                    onPress={() => navigation.navigate('Prescriptions')}
                  />
                </View>
              ))}
              <CardActions>
                <CardAction first label="All records" onPress={() => navigation.navigate('MyRecords')} />
                <CardAction label="Prescriptions" onPress={() => navigation.navigate('Prescriptions')} />
              </CardActions>
            </Card>
          </>
        )}

        <View style={{ height: 12 }} />

        {/* Virtual care and the ambulance lost their tiles when the quick-tile
            grid went; without these two rows Home has no route to either. */}
        <Card>
          <Row
            icon="videocam-outline"
            title="See a doctor from home"
            sub={virtualDoctors ? `${virtualDoctors} ${virtualDoctors === 1 ? 'doctor' : 'doctors'} available for video or chat` : 'Video or chat consultations'}
            chevron
            onPress={() => navigation.navigate('VirtualCare')}
          />
          <Hair />
          <Row
            icon="car-outline"
            title="Ambulance"
            sub="Request a crew, or book an emergency slot"
            chevron
            onPress={() => navigation.navigate('AmbulanceHome')}
          />
        </Card>

        <View style={{ height: 12 }} />

        <SectionHead calm title="Near you" action="See all" onAction={() => navigation.navigate('Search')} />
        {loading && hospitals.length === 0 ? (
          <View style={{ marginHorizontal: 16 }}><SkeletonCard /></View>
        ) : hospitals.length === 0 ? (
          <Card><Empty icon="business-outline" title="No hospitals to show yet"
            body="We could not reach the hospital list. Pull down to try again." /></Card>
        ) : (
          <Card>
            {hospitals.slice(0, 3).map((h, i) => (
              <View key={String(h.id)}>
                {i > 0 && <Hair />}
                <Row
                  icon="business-outline"
                  title={h.name}
                  sub={`${h.rating ? `★ ${h.rating.toFixed(1)} · ` : ''}${formatDistance(h.distanceKm, h.city)}`}
                  chevron
                  onPress={() => navigation.navigate('HospitalProfile', { hospital: h })}
                />
              </View>
            ))}
          </Card>
        )}
      </Body>

      {/* Over the page, not inside it: the patient may be mid-scroll through
          their queue tile, and a card that pushed the layout down would move
          the thing they were reading. Dismissals and the one-at-a-time rule
          live in the component. */}
      {!!user && prompts.length > 0 && (
        <FloatingPrompts
          prompts={prompts}
          patientId={user.id}
          onChanged={load}
          onOpenPlan={() => navigation.navigate('CarePlans')}
          onOpenAppointment={id => {
            // AppointmentDetail is given the whole row, not an id -- it reads a
            // dozen embedded fields off it and has no fetch of its own. The
            // prompt's appointment is nearly always the one this screen already
            // loaded, so pass that; otherwise send them to the list, which can
            // open any of them.
            const row = [activeAppt, nextAppt].find(a => a?.id === id)
            if (row) navigation.navigate('AppointmentDetail', { appointment: row })
            else navigation.navigate('MainTabs', { screen: 'Appointments' })
          }}
        />
      )}
    </Screen>
  )
}
