import { useState, useCallback, useEffect } from 'react'
import { View, ScrollView, ActivityIndicator, RefreshControl } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useFocusEffect } from '@react-navigation/native'
import {
  Screen, AppBar, Body, Card, Row, Hair, Chip, SearchField, Btn,
  Empty, Initials, Notice, Sheet, DetailRow, type PillTone,
} from '@queue/shared/components/q'
import { intentPill, INTENT_COPY, intentHistory, type AttendanceIntent, type IntentRecord } from '@queue/shared/lib/appointmentIntent'
import { startConversation } from '@queue/shared/lib/chat'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth }  from '@queue/shared/contexts/AuthContext'
import { supabase } from '@queue/shared/lib/supabase'
import { haptics }  from '@queue/shared/lib/haptics'
import { todayLocalDate } from '@queue/shared/lib/format'
import { statusBadgeColors } from '@queue/shared/lib/statusColors'
import { RescheduleModal } from '@queue/shared/components/RescheduleModal'
import { rescheduleHospitalAppointment } from '@queue/shared/lib/api'
import {
  UNAPPROVED_FOR_QUEUE, DECIDABLE_APPROVAL, APPROVABLE_STATUSES, unapprovedReason,
} from '@queue/shared/lib/approval'

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')

interface Appt {
  id: string
  booking_ref: string
  appointment_date: string
  start_time: string
  type: string
  status: string
  approval_status: string | null
  reason: string | null
  urgency: string | null
  queue_position: number | null
  walkin_patient_name: string | null
  walkin_patient_phone: string | null
  patient: { id: string; full_name: string; phone: string | null; patient_number: string | null } | null
  doctor: { full_name: string } | null
  clinic: { name: string } | null
  /**
   * What the patient answered when reminded. Null is "has not answered", which
   * is NOT "not coming" -- most patients will never answer, and a day list that
   * marked them all absent would be a list nobody trusts.
   */
  attendance_intent: AttendanceIntent | null
  attendance_intent_at: string | null
}

type FilterTab = 'pending' | 'today' | 'upcoming' | 'past' | 'all'


function fmt12(time: string) {
  if (!time) return '—'
  const [hStr, mStr] = time.split(':')
  const h = parseInt(hStr)
  return `${h % 12 || 12}:${mStr} ${h >= 12 ? 'PM' : 'AM'}`
}

function fmtDate(d: string) {
  if (!d) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' })
}

/**
 * What can actually be done to one booking right now.
 *
 * Computed in one place because the row and the sheet both need it, and the one
 * failure mode worse than a missing button is two surfaces disagreeing about
 * whether an action exists. Each clause mirrors a server-side guard; a button
 * the server will refuse is worse than no button.
 */
function actionsFor(appt: Appt) {
  return {
    /**
     * No date clause. The server's approve guard has none either -- it checks
     * approval_status and status only -- and a patient who turns up a day late
     * with a booking nobody got round to deciding is exactly the case where
     * staff need to be able to decide it. The Pending tab's own query still
     * excludes past dates, so this only widens the All and Past tabs.
     */
    canApprove: appt.approval_status === DECIDABLE_APPROVAL
      && APPROVABLE_STATUSES.includes(appt.status),

    /**
     * Likewise no date clause: see handleCheckIn. Approval is the only gate,
     * and `expired` counts as unapproved.
     */
    canCheckIn: ['pending', 'confirmed'].includes(appt.status)
      && !UNAPPROVED_FOR_QUEUE.includes(appt.approval_status ?? ''),

    /** Moving the visit is only safe before the patient is in a queue: once
     *  checked in, the queue trigger owns the ordering. */
    canReschedule: ['pending', 'confirmed'].includes(appt.status),

    /**
     * Mirrors the server's own guard (case 'mark_no_show'): pending, confirmed
     * or checked_in only -- a consultation that has started cannot become a
     * no-show. The web dashboard has always been able to do this and the app
     * could not, which left a booking nobody turned up for sitting in Today
     * and Upcoming for ever with no way to close it from a phone.
     */
    canMarkNoShow: ['pending', 'confirmed', 'checked_in'].includes(appt.status),
  }
}

interface Props { navigation: any }

export function StaffAppointmentsScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { staffProfile } = useAuth()
  const sc = statusBadgeColors(t)
  const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
    pending:          { label: 'Pending',           color: sc.pending.text,          bg: sc.pending.bg },
    pending_approval: { label: 'Awaiting Approval',  color: sc.pending_approval.text, bg: sc.pending_approval.bg },
    confirmed:        { label: 'Confirmed',          color: sc.confirmed.text,        bg: sc.confirmed.bg },
    checked_in:       { label: 'Checked In',         color: sc.checked_in.text,       bg: sc.checked_in.bg },
    in_progress:      { label: 'In Progress',        color: sc.in_progress.text,      bg: sc.in_progress.bg },
    completed:        { label: 'Completed',          color: sc.completed.text,        bg: sc.completed.bg },
    cancelled:        { label: 'Cancelled',          color: sc.cancelled.text,        bg: sc.cancelled.bg },
    no_show:          { label: 'No Show',            color: sc.no_show.text,          bg: sc.no_show.bg },
  }
  const [appts,      setAppts]      = useState<Appt[]>([])
  const [loading,    setLoading]    = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [actioning,  setActioning]  = useState<string | null>(null)
  // Pre-check-in only; see the gate on the button below.
  const [rescheduling, setRescheduling] = useState<Appt | null>(null)
  // The open row sheet, held as an ID rather than the row itself so that the
  // sheet re-reads the appointment from `appts` after every reload. Holding the
  // object would leave the sheet showing the state the booking was in when it
  // was tapped -- still offering Approve on something just approved.
  const [sheetId, setSheetId] = useState<string | null>(null)
  // Today, not Pending. Pending is exception work -- it is empty most of the
  // day, and landing the desk on an empty list every morning taught them the
  // screen was broken. The count on the Pending tab is what pulls them over
  // when there is actually a decision to make.
  const [tab,        setTab]        = useState<FilterTab>('today')
  const [search,     setSearch]     = useState('')
  // How many bookings closed with nobody deciding. Shown so that a Pending tab
  // which has just emptied does not look like the bookings vanished.
  const [expiredCount, setExpiredCount] = useState(0)
  // How many bookings each tab holds, shown on the tab itself.
  //
  // Without these, every tab that happens to be empty reads as a broken screen.
  // That is not a hypothetical: a hospital with no booking today and nothing
  // awaiting a decision -- the normal state of a quiet morning -- opened this
  // screen, saw an empty list, and concluded the app could not see its
  // bookings at all. A number on each tab answers "where are they, then?"
  // before the question gets asked, and it is the one piece of information a
  // list cannot carry when it has no rows.
  const [counts, setCounts] = useState<Record<FilterTab, number | null>>({
    pending: null, today: null, upcoming: null, past: null, all: null,
  })
  // Which of the loaded bookings have actually been paid for.
  //
  // This matters now in a way it did not before: payment is taken before a
  // booking exists, so a booking that is NOT paid for is either an abandoned
  // checkout the release sweep has not reached yet, or an HMO booking that
  // settles with the insurer at this desk. Both are things the person checking
  // the patient in needs to know, and neither is visible from the status.
  //
  // `null` means "we could not tell" rather than "not paid" -- a staff account
  // whose RLS does not reach the payments table would otherwise be shown every
  // booking as unpaid, which is a worse lie than saying nothing.
  const [paidIds, setPaidIds] = useState<Set<string> | null>(null)

  const hospitalId = staffProfile?.hospitalId
  const today = todayLocalDate()

  const load = useCallback(async (silent = false) => {
    // No hospital means nothing to load and never will be; returning without
    // clearing `loading` leaves this screen on a spinner for ever.
    if (!hospitalId) { setLoading(false); return }
    if (!silent) setLoading(true)

    let query = supabase
      .from('appointments')
      .select('id, booking_ref, appointment_date, start_time, type, status, approval_status, reason, urgency, queue_position, attendance_intent, attendance_intent_at, walkin_patient_name, walkin_patient_phone, patient:users!appointments_patient_id_fkey(id, full_name, phone, patient_number), doctor:doctors!appointments_doctor_id_fkey(full_name), clinic:hospital_clinics!appointments_clinic_id_fkey(name)')
      .eq('hospital_id', hospitalId)
      .order('appointment_date', { ascending: false })
      .order('start_time', { ascending: true })
      .limit(200)

    if (tab === 'pending') {
      // Only bookings a decision can still be made on. This tab used to key on
      // approval_status alone, so it kept offering bookings that had since been
      // cancelled or missed: approving one was refused, and the row came back
      // the next day. Those are closed out as 'expired' now, and these two
      // filters keep the tab honest in between sweeps.
      query = query
        .eq('approval_status', 'pending_approval')
        .in('status', ['pending', 'confirmed', 'checked_in', 'in_progress'])
        .gte('appointment_date', today)
    } else if (tab === 'today') {
      query = query.eq('appointment_date', today)
    } else if (tab === 'upcoming') {
      query = query.gt('appointment_date', today)
    } else if (tab === 'past') {
      query = query.lt('appointment_date', today)
    }
    // 'all' adds no date filter: every booking this hospital has, newest first,
    // which is the one view that answers "is this patient's booking in here at
    // all?" without the operator having to guess which tab it fell into.

    // One head-count per tab, plus the expired tally, all in flight together.
    // These are `head: true` so no rows cross the wire -- only the number.
    const base = () => supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('hospital_id', hospitalId)
    const [cPending, cToday, cUpcoming, cPast, cAll, cExpired] = await Promise.all([
      base().eq('approval_status', 'pending_approval')
        .in('status', ['pending', 'confirmed', 'checked_in', 'in_progress'])
        .gte('appointment_date', today),
      base().eq('appointment_date', today),
      base().gt('appointment_date', today),
      base().lt('appointment_date', today),
      base(),
      base().eq('approval_status', 'expired'),
    ])
    setCounts({
      pending:  cPending.count  ?? 0,
      today:    cToday.count    ?? 0,
      upcoming: cUpcoming.count ?? 0,
      past:     cPast.count     ?? 0,
      all:      cAll.count      ?? 0,
    })
    setExpiredCount(cExpired.count ?? 0)

    const { data } = await query
    // See FrontDeskQueueScreen.tsx: Supabase's generated types model these FK
    // joins as arrays even though each appointment has exactly one of each.
    const rows = (data ?? []) as unknown as Appt[]
    setAppts(rows)

    if (rows.length === 0) {
      setPaidIds(new Set())
    } else {
      const { data: pays, error: payErr } = await supabase
        .from('payments')
        .select('appointment_id')
        .in('appointment_id', rows.map(r => r.id))
        .eq('status', 'success')
      setPaidIds(payErr
        ? null
        : new Set((pays ?? []).map(r => (r as { appointment_id: string }).appointment_id)))
    }
    setLoading(false)
    setRefreshing(false)
  }, [hospitalId, tab])

  useFocusEffect(useCallback(() => { load() }, [load]))

  useEffect(() => {
    if (!hospitalId) return
    const ch = supabase
      .channel(`staff-appts:${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: `hospital_id=eq.${hospitalId}` }, () => load(true))
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [hospitalId, load])

  async function handleApprove(appt: Appt) {
    setActioning(appt.id)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const jwt = session?.access_token
      if (!jwt) throw new Error('Not authenticated')
      const res = await fetch(`${API_URL}/api/appointments/${appt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ action: 'approve' }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? 'Approval failed')
      }
      haptics.success()
      load(true)
    } catch (e) {
      haptics.error()
      Alert.alert('Error', e instanceof Error ? e.message : 'Approval failed')
    } finally {
      setActioning(null)
    }
  }

  /**
   * Put this patient in today's queue, whatever date the booking was made for.
   *
   * The common case this exists for: the patient turns up on a different day
   * than they booked, or outside the hours they chose. They are at the desk; the
   * hospital decides whether to see them. The server stamps check_in_date =
   * today regardless of appointment_date (web/src/lib/appointment-checkin.ts),
   * so they join today's physical queue and the original date becomes history.
   *
   * Approval is the one thing that still blocks, and it is not a date question:
   * a booking nobody accepted must not reach a doctor.
   */
  async function handleCheckIn(appt: Appt) {
    const blocked = unapprovedReason(appt.approval_status)
    if (blocked) { Alert.alert('Cannot check in', blocked); return }

    if (appt.appointment_date !== today) {
      const ahead = appt.appointment_date > today
      const go = await new Promise<boolean>(resolve => Alert.alert(
        ahead ? 'Patient is here early' : 'Booking was for an earlier day',
        `This booking is for ${fmtDate(appt.appointment_date)}, not today. `
          + `Check them into today's queue anyway?`,
        [
          { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Check in', onPress: () => resolve(true) },
        ],
      ))
      if (!go) return
    }

    setActioning(appt.id)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const jwt = session?.access_token
      if (!jwt) throw new Error('Not authenticated')
      // The dedicated action, not a status write: it is what sets check_in_date
      // and lets the renumber trigger assign a queue position atomically.
      const res = await fetch(`${API_URL}/api/appointments/${appt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ action: 'check_in' }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? 'Check-in failed')
      }
      haptics.success()
      load(true)
    } catch (e) {
      haptics.error()
      Alert.alert('Error', e instanceof Error ? e.message : 'Check-in failed')
    } finally {
      setActioning(null)
    }
  }

  async function handleReject(appt: Appt) {
    Alert.alert('Reject Booking', 'Cancel this appointment request?', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: async () => {
        setActioning(appt.id)
        try {
          const { data: { session } } = await supabase.auth.getSession()
          const jwt = session?.access_token
          if (!jwt) throw new Error('Not authenticated')
          // The API requires a non-empty rejection note (it's shown to the patient in
          // their refund notification) -- mirrors the generic note the web dashboard's
          // front-desk reject action sends (rejectPendingApprovalAppointment).
          const res = await fetch(`${API_URL}/api/appointments/${appt.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
            body: JSON.stringify({ action: 'reject', note: 'Cancelled by hospital staff' }),
          })
          if (!res.ok) {
            const body = await res.json().catch(() => null)
            throw new Error(body?.error ?? 'Rejection failed')
          }
          haptics.success()
          load(true)
        } catch (e) {
          haptics.error()
          Alert.alert('Error', e instanceof Error ? e.message : 'Rejection failed')
        } finally {
          setActioning(null)
        }
      }}
    ])
  }

  /**
   * The patient never came. Closes the booking out so it stops appearing as
   * work: the server stamps no_show_at and a 48-hour reschedule deadline, which
   * is what gives the patient a window to rebook without paying again.
   */
  async function handleNoShow(appt: Appt) {
    Alert.alert(
      'Mark as no-show?',
      `${appt.patient?.full_name ?? appt.walkin_patient_name ?? 'This patient'} did not attend. `
        + 'They get 48 hours to rebook this visit.',
      [
        { text: 'Keep waiting', style: 'cancel' },
        { text: 'No-show', style: 'destructive', onPress: async () => {
          setActioning(appt.id)
          try {
            const { data: { session } } = await supabase.auth.getSession()
            const jwt = session?.access_token
            if (!jwt) throw new Error('Not authenticated')
            const res = await fetch(`${API_URL}/api/appointments/${appt.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
              body: JSON.stringify({ action: 'mark_no_show' }),
            })
            if (!res.ok) {
              const body = await res.json().catch(() => null)
              throw new Error(body?.error ?? 'Could not mark no-show')
            }
            haptics.success()
            setSheetId(null)
            load(true)
          } catch (e) {
            haptics.error()
            Alert.alert('Error', e instanceof Error ? e.message : 'Could not mark no-show')
          } finally {
            setActioning(null)
          }
        } },
      ],
    )
  }

  // Client-side filter over the rows already loaded (no extra request).
  //
  // A patient at the desk says one of four things: their name, their booking
  // reference, their patient number, or their phone number. Matching only the
  // first two left the desk unable to find a booking from the card the patient
  // was holding. Punctuation and spacing are stripped from both sides of an
  // identifier comparison, so "QB-001326", "qb001326" and "QB 001326" are the
  // same number, and a phone number copied off a scrap of paper still matches.
  const q = search.trim().toLowerCase()
  const loose = q.replace(/[^a-z0-9]/g, '')
  const filtered = q
    ? appts.filter(a => {
        const name = (a.patient?.full_name ?? a.walkin_patient_name ?? '').toLowerCase()
        if (name.includes(q)) return true
        if (!loose) return false
        return [a.booking_ref, a.patient?.patient_number, a.patient?.phone, a.walkin_patient_phone]
          .some(v => v && v.toLowerCase().replace(/[^a-z0-9]/g, '').includes(loose))
      })
    : appts

  // Re-read by id on every render, so the sheet shows the booking as it is now
  // rather than as it was when tapped. If it has left the current tab's filter
  // -- approving one drops it out of Pending -- there is nothing left to act on
  // and the sheet closes itself, which is the right answer to "I just dealt
  // with this".
  const sheetAppt = sheetId ? appts.find(a => a.id === sheetId) ?? null : null

  /**
   * The reason the patient gave, fetched only when a sheet is open.
   *
   * Not part of the list query: it is one extra row per appointment that only
   * matters once somebody opens the booking, and joining it into a 200-row day
   * list would make every refresh heavier for a field read a handful of times a
   * session.
   */
  const [intentNote, setIntentNote] = useState<string | null>(null)
  useEffect(() => {
    if (!sheetId) { setIntentNote(null); return }
    let gone = false
    intentHistory(sheetId)
      .then((rows: IntentRecord[]) => {
        if (!gone) setIntentNote(rows.find(r => !!r.reason)?.reason ?? null)
      })
      .catch(() => { if (!gone) setIntentNote(null) })
    return () => { gone = true }
  }, [sheetId])

  const TABS: { key: FilterTab; label: string }[] = [
    { key: 'pending',  label: 'Pending' },
    { key: 'today',    label: 'Today' },
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'past',     label: 'Past' },
    { key: 'all',      label: 'All' },
  ]

  return (
    <Screen>
      {/* The booking action lives on the list it adds to. A desk looking at
          "nothing on Thursday" is exactly the moment somebody asks for a date,
          and the alternative was three taps through More. */}
      <AppBar large title="Appointments" right={
        <Btn label="Book" small icon="calendar-number-outline"
          onPress={() => navigation.navigate('BookForPatient')} />
      } />

      <SearchField value={search} onChangeText={setSearch} placeholder="Name, booking ref, patient ID or phone…" />

      <ScrollView
        horizontal showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {TABS.map(tb => {
          const n = counts[tb.key]
          return (
            <Chip
              key={tb.key}
              // The count joins the label rather than sitting in a separate
              // badge: Chip draws one line of text, and a number in that line
              // is read at the same glance as the word.
              label={n === null ? tb.label : `${tb.label} ${n}`}
              on={tab === tb.key}
              onPress={() => setTab(tb.key)} />
          )
        })}
      </ScrollView>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.q.primary} />
        </View>
      ) : (
        <Body refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true) }}
            tintColor={t.q.primary} colors={[t.q.primary]} />
        }>
          {filtered.length === 0 ? (
            <Card style={{ marginTop: 12 }}>
              <Empty
                icon="calendar-outline"
                title={search ? 'Nothing matches that'
                  : tab === 'pending' ? 'Nothing to approve'
                  : tab === 'today' ? 'No bookings for today'
                  : 'No appointments'}
                // An empty list has to say where the bookings are, or it reads
                // as a screen that cannot see them. The count of everything
                // this hospital has is the answer, and on Today it comes with
                // the thing the desk actually needs next: a patient standing
                // there who booked for another day is found by searching, and
                // checked in from whatever date their booking carries.
                body={search
                  ? `Nothing matches “${search}”. Try their booking reference, patient ID or phone number.`
                  : tab === 'pending'
                    ? 'Every booking has been decided.'
                    : [
                        tab === 'today'
                          ? 'Nobody is booked in today.'
                          : 'Nothing in this view.',
                        counts.all
                          ? `This hospital has ${counts.all} booking${counts.all === 1 ? '' : 's'} in all — tap All to see them.`
                          : '',
                        tab === 'today'
                          ? 'A patient here on a different day than they booked: search their name or ID, then check them in — they join today’s queue.'
                          : '',
                      ].filter(Boolean).join(' ')}
              />
            </Card>
          ) : (
            <Card>
              {filtered.map((appt, i) => {
                const isExpired = appt.approval_status === 'expired'
                const dispStatus = appt.approval_status === 'pending_approval' ? 'pending_approval' : appt.status
                const isLoading = actioning === appt.id
                // A decision is only offered where one can actually be made --
                // see actionsFor(). A button that always errors is worse than no
                // button.
                const { canApprove, canCheckIn, canReschedule } = actionsFor(appt)
                const isEmergency = appt.urgency === 'emergency'

                const pill: { label: string; tone: PillTone; solid?: boolean } =
                  isExpired ? { label: 'Expired', tone: 'neutral' }
                  : isEmergency ? { label: 'Emergency', tone: 'red', solid: true }
                  : dispStatus === 'pending_approval' ? { label: 'Awaiting', tone: 'amber', solid: true }
                  : dispStatus === 'in_progress' ? { label: 'In progress', tone: 'teal', solid: true }
                  : dispStatus === 'checked_in' ? { label: 'Checked in', tone: 'teal' }
                  : dispStatus === 'confirmed' ? { label: 'Confirmed', tone: 'green' }
                  : dispStatus === 'completed' ? { label: 'Seen', tone: 'neutral' }
                  : dispStatus === 'no_show' ? { label: 'No show', tone: 'neutral' }
                  : { label: dispStatus.replace(/_/g, ' '), tone: 'neutral' }

                return (
                  <View key={appt.id}>
                    {i > 0 && <Hair />}
                    <Row
                      leading={<Initials name={appt.patient?.full_name ?? appt.walkin_patient_name} size={40} />}
                      tint={isEmergency}
                      title={appt.patient?.full_name ?? appt.walkin_patient_name ?? 'Walk-in'}
                      sub={[
                        appt.clinic?.name,
                        `${fmtDate(appt.appointment_date)} · ${fmt12(appt.start_time)}`,
                        appt.doctor?.full_name,
                        // The patient's own answer, where they gave one. Only
                        // for a booking that has not happened yet: "confirmed
                        // coming" on a visit that is over is noise, and
                        // "not coming" on one they attended is wrong.
                        !['completed', 'cancelled', 'no_show'].includes(appt.status) && appt.attendance_intent
                          ? INTENT_COPY[appt.attendance_intent].short
                          : null,
                        appt.booking_ref,
                      ].filter(Boolean).join(' · ')}
                      pill={pill.label}
                      pillTone={pill.tone}
                      pillSolid={pill.solid}
                      chevron
                      onPress={() => { haptics.tap(); setSheetId(appt.id) }}
                    />

                    {/* Only the two decisions that get made dozens of times a
                        session stay on the row. Reschedule and Message moved
                        into the sheet: four buttons under every row turned the
                        list into a wall of chrome and pushed the next patient's
                        name off screen. Tapping the row reaches all of them. */}
                    {(canApprove || canCheckIn) && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingBottom: 12 }}>
                        {canApprove && (
                          <>
                            <Btn label="Approve" small loading={isLoading} disabled={!!actioning}
                              onPress={() => handleApprove(appt)} />
                            <Btn label="Decline" variant="secondary" small disabled={!!actioning}
                              onPress={() => handleReject(appt)} />
                          </>
                        )}
                        {canCheckIn && (
                          <Btn label="Check in" small={true} variant={canApprove ? 'secondary' : 'primary'}
                            icon="arrow-forward" loading={isLoading && !canApprove} disabled={!!actioning}
                            onPress={() => handleCheckIn(appt)} />
                        )}
                      </View>
                    )}

                    {!!appt.reason && (
                      <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                        <Text numberOfLines={2} style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink60 }}>
                          {appt.reason}
                        </Text>
                      </View>
                    )}
                  </View>
                )
              })}
            </Card>
          )}

          {/* Answers the question the Pending tab now raises: bookings that sat
              here undecided until they died are no longer offered, and this is
              where they went. Without it an emptied tab reads as data loss. */}
          {tab === 'pending' && expiredCount > 0 && (
            <Notice tone="neutral" icon="time-outline">
              {expiredCount === 1
                ? '1 booking closed without a decision and can no longer be approved.'
                : `${expiredCount} bookings closed without a decision and can no longer be approved.`}
              {' '}They are marked Expired under Past.
            </Notice>
          )}
        </Body>
      )}

      {/* The row sheet. Read from `appts` by id, so it reflects every reload and
          the realtime channel -- an approval made here repaints it in place
          rather than leaving a stale Approve button behind. It closes itself if
          the booking leaves the current tab's filter as a result. */}
      {sheetAppt && (() => {
        const a = sheetAppt
        const { canApprove, canCheckIn, canReschedule, canMarkNoShow } = actionsFor(a)
        const blocked = unapprovedReason(a.approval_status)
        const busy = !!actioning
        return (
          <Sheet
            title={a.patient?.full_name ?? a.walkin_patient_name ?? 'Walk-in'}
            sub={a.booking_ref}
            onClose={() => setSheetId(null)}>
            <DetailRow label="When" value={`${fmtDate(a.appointment_date)} · ${fmt12(a.start_time)}`} />
            <DetailRow label="Status"
              value={a.approval_status === 'pending_approval' ? 'Awaiting approval'
                : a.approval_status === 'expired' ? 'Expired — never decided'
                : STATUS_META[a.status]?.label ?? a.status} />
            {!!a.clinic?.name && <DetailRow label="Clinic" value={a.clinic.name} />}
            <DetailRow label="Doctor" value={a.doctor?.full_name ?? 'Not assigned yet'} />
            <DetailRow label="Visit" value={a.type === 'virtual' ? 'Video consultation' : 'In person'} />
            {paidIds !== null && (
              <DetailRow
                label="Payment"
                value={paidIds.has(a.id)
                  ? 'Paid online'
                  : 'Not paid — collect at the desk'} />
            )}
            {a.urgency === 'emergency' && <DetailRow label="Urgency" value="Emergency" />}
            {!!(a.patient?.phone ?? a.walkin_patient_phone) && (
              <DetailRow label="Phone" value={a.patient?.phone ?? a.walkin_patient_phone ?? ''} mono />
            )}
            <DetailRow label="Reason" value={a.reason || '—'} />
            {/* The patient's answer to the reminder, and the reason if they
                gave one. The reason is the whole value of this to a clinic --
                "my husband is travelling and I have no transport" is actionable
                in a way that "not coming" is not -- so it is printed in full
                rather than truncated to a pill. */}
            <DetailRow
              label="Coming?"
              value={a.attendance_intent ? INTENT_COPY[a.attendance_intent].short : 'No answer yet'}
              last={!intentNote}
            />
            {!!intentNote && (
              <DetailRow label="They said" value={intentNote} last />
            )}

            {/* Why nothing can be done, when that is the case. An empty action
                area reads as a broken screen; a sentence reads as an answer. */}
            {!!blocked && !canApprove && (
              <View style={{ paddingTop: 12 }}>
                <Notice tone="neutral" icon="information-circle-outline">{blocked}</Notice>
              </View>
            )}

            <View style={{ gap: 10, padding: 14 }}>
              {canApprove && (
                <>
                  <Btn label="Approve booking" loading={busy} disabled={busy}
                    onPress={async () => { await handleApprove(a) }} />
                  <Btn label="Decline booking" variant="secondary" disabled={busy}
                    onPress={() => handleReject(a)} />
                </>
              )}
              {canCheckIn && (
                <Btn
                  label={a.appointment_date === today ? 'Check in to queue' : "Check in to today's queue"}
                  variant={canApprove ? 'secondary' : 'primary'}
                  icon="arrow-forward" disabled={busy}
                  onPress={async () => { await handleCheckIn(a) }} />
              )}
              {canReschedule && (
                <Btn label="Reschedule" variant="secondary" icon="calendar-outline" disabled={busy}
                  onPress={() => { setSheetId(null); setRescheduling(a) }} />
              )}
              {canMarkNoShow && (
                <Btn label="Mark as no-show" variant="secondary" icon="person-remove-outline" disabled={busy}
                  onPress={() => handleNoShow(a)} />
              )}
              {!!a.patient?.id && (
                <Btn
                  label="Message patient" variant="secondary" icon="chatbubble-ellipses-outline"
                  onPress={async () => {
                    haptics.tap()
                    const r = await startConversation('patient', a.patient!.id, a.id)
                    if (r.ok) { setSheetId(null); navigation.navigate('Chat', { conversationId: r.data }) }
                    else Alert.alert('Messages', r.notReady
                      ? 'Messaging is being switched on. Please check back soon.'
                      : r.error)
                  }}
                />
              )}
            </View>
          </Sheet>
        )
      })()}

      {rescheduling && (
        <RescheduleModal
          patientName={rescheduling.patient?.full_name ?? rescheduling.walkin_patient_name ?? undefined}
          onClose={() => setRescheduling(null)}
          onConfirm={async payload => {
            const err = await rescheduleHospitalAppointment(rescheduling.id, payload)
            if (err) return err
            setRescheduling(null)
            await load(true)
            return null
          }}
        />
      )}
    </Screen>
  )
}
