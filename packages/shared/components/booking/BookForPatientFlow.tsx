/**
 * Booking an appointment for a patient who is not holding the phone.
 *
 * One component, three callers: the hospital app's front desk and admins, and
 * the doctor app. They differ only in whether a doctor can be chosen -- a
 * doctor books against themselves and the server enforces it, so that app
 * passes `asDoctor` and never sees the picker.
 *
 * The shape of the screen follows what the person doing it actually has in
 * front of them: a Patient ID read out across a desk or down a phone line.
 * So the ID comes first and nothing else is asked until a real person has been
 * found and named back to them -- booking against a mistyped code is the one
 * mistake here that is invisible until the patient fails to arrive.
 */
import { useState } from 'react'
import { View, Platform, KeyboardAvoidingView } from 'react-native'
import { Text } from '../ui/Typography'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row,
  Field, Notice, Btn, BottomBar, Initials, Mono, Chip, Sheet,
} from '../q'
import { CalendarPicker } from '../CalendarPicker'
import { TimePicker, prettyTime } from './TimePicker'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { todayLocalDate } from '../../lib/format'
import {
  lookupPatientByIdForBooking, bookAppointmentForPatient,
  HOSPITAL_REASONS, DOCTOR_REASONS,
  type LookedUpPatient, type BookedForPatient, type VisitType, type MatchedOn,
} from '../../lib/bookForPatient'

export interface BookableDoctor {
  id: string
  full_name: string
  title?: string | null
  specialty_name?: string | null
}

export interface BookableClinic {
  id: string
  name: string
}

export interface BookForPatientFlowProps {
  onBack: () => void
  /** The doctor app. Hides the doctor picker; the server books them anyway. */
  asDoctor?: boolean
  /** Staff only. Empty is fine -- the booking is then left for the desk to assign. */
  doctors?: BookableDoctor[]
  clinics?: BookableClinic[]
  /** Front desk pinned to one department: preselected and not offered. */
  lockedClinicId?: string | null
  /** Called after a successful booking, so a queue or list behind can refresh. */
  onBooked?: (booking: BookedForPatient) => void
}

function addDays(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** "Mon 15 Dec" -- the form a person confirms a date in, not an ISO string. */
function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/

export function BookForPatientFlow({
  onBack, asDoctor, doctors = [], clinics = [], lockedClinicId, onBooked,
}: BookForPatientFlowProps) {
  const { theme: t } = useTheme()

  const [code, setCode] = useState('')
  const [looking, setLooking] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [patient, setPatient] = useState<LookedUpPatient | null>(null)
  const [knownHere, setKnownHere] = useState(true)
  /** Which identifier answered, so the card can name it. */
  const [matchedOn, setMatchedOn] = useState<MatchedOn>('patient_code')

  const [date, setDate] = useState('')
  /** null means "earliest available", which is a choice and not an omission. */
  const [startTime, setStartTime] = useState<string | null>(null)
  const [reasonPick, setReasonPick] = useState<string | null>(null)
  const [reasonOpen, setReasonOpen] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const [timeOpen, setTimeOpen] = useState(false)
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [clinicId, setClinicId] = useState<string | null>(lockedClinicId ?? null)
  /**
   * A doctor acting alone can arrange a video consultation or a home visit they
   * make themselves -- not a slot in a hospital clinic, which is the hospital's
   * booking and reaches them through the clinic flow or a referral. So the two
   * sides offer different lists, and start on different defaults.
   */
  const VISIT_TYPES: { key: VisitType; label: string }[] = asDoctor
    ? [{ key: 'virtual', label: 'Video consult' }, { key: 'home_visit', label: 'Home visit' }]
    : [{ key: 'in-person', label: 'In person' }, { key: 'virtual', label: 'Video consult' }]
  const [visitType, setVisitType] = useState<VisitType>(asDoctor ? 'virtual' : 'in-person')
  const [homeAddress, setHomeAddress] = useState('')
  const [urgency, setUrgency] = useState<'routine' | 'urgent'>('routine')
  const [reason, setReason] = useState('')

  const [booking, setBooking] = useState(false)
  const [bookError, setBookError] = useState<string | null>(null)
  const [done, setDone] = useState<BookedForPatient | null>(null)

  async function find() {
    if (!code.trim()) return
    setLooking(true)
    setLookupError(null)
    const res = await lookupPatientByIdForBooking(code)
    setLooking(false)

    if (res.state === 'found') {
      haptics.success()
      setPatient(res.patient)
      setKnownHere(res.knownHere)
      setMatchedOn(res.matchedOn)
      return
    }
    setPatient(null)
    setLookupError(res.state === 'not_found'
      // Named as a typing problem rather than "no such patient", because at a
      // desk it nearly always is one, and because the alternative reading --
      // "this person is not registered" -- is something this lookup is not
      // allowed to tell you.
      ? 'Nothing matched that. Check it and try again, or ask for their Patient ID.'
      : res.message)
  }

  function clearPatient() {
    setPatient(null)
    setCode('')
    setLookupError(null)
  }

  const REASONS = asDoctor ? DOCTOR_REASONS : HOSPITAL_REASONS

  const dateValid = DATE_RE.test(date) && date >= todayLocalDate()
  // A home visit with no address is a visit that cannot happen, so the button
  // stays down rather than letting the server refuse it.
  const addressOk = visitType !== 'home_visit' || homeAddress.trim().length >= 6
  const canBook = !!patient && dateValid && addressOk && !!reasonPick && !booking

  async function submit() {
    if (!patient || !dateValid) return
    setBooking(true)
    setBookError(null)
    const res = await bookAppointmentForPatient({
      // The identifier the record actually holds, echoed back by the lookup,
      // rather than whatever was typed -- so a record number typed off a file
      // still books, and a transposed character cannot slip through a second
      // resolution on the server.
      code: patient.patientCode ?? patient.patientNumber ?? code,
      date,
      // null is "earliest available", which the server reads as no startTime.
      startTime: startTime ?? undefined,
      doctorId: asDoctor ? undefined : (doctorId ?? undefined),
      clinicId: asDoctor ? undefined : (clinicId ?? undefined),
      type: visitType,
      homeVisitAddress: visitType === 'home_visit' ? homeAddress.trim() : undefined,
      urgency,
      reason: reasonPick ?? '',
      note: reason.trim() || undefined,
    })
    setBooking(false)

    if (!res.ok) {
      setBookError(res.error)
      return
    }
    haptics.success()
    setDone(res.booking)
    onBooked?.(res.booking)
  }

  // ── Booked ────────────────────────────────────────────────────────────────
  if (done) {
    return (
      <Screen>
        <AppBar title="Booked" onBack={onBack} />
        <Body>
          <Card>
            <View style={{ padding: 18, gap: 12, alignItems: 'center' }}>
              <View style={{
                width: 52, height: 52, borderRadius: 26, backgroundColor: t.q.greenBg,
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Ionicons name="checkmark" size={28} color={t.q.green} />
              </View>
              <Text style={{ fontSize: 17, fontWeight: '700', color: t.q.ink, textAlign: 'center' }}>
                {done.patientName} is booked
              </Text>
              {/* What kind of visit, because "booked" does not tell the patient
                  whether to travel, stay in, or wait for a video call -- and the
                  person at the desk is about to say this out loud. */}
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: t.q.ink70, textAlign: 'center' }}>
                {done.type === 'home_visit' ? 'Home visit · '
                  : done.type === 'virtual' ? 'Video consult · ' : ''}
                {prettyDate(done.date)}
                {done.slotReserved ? ` at ${done.startTime.slice(0, 5)}` : ''}
              </Text>
              <Mono size={12} weight="700" color={t.q.ink60}>{done.bookingRef}</Mono>
            </View>
            <Hair />
            <View style={{ padding: 14, gap: 8 }}>
              {/* Said plainly, because it is the difference between a time the
                  patient can rely on and one the desk may still move. */}
              {!done.slotReserved && (
                <Notice tone="amber" icon="time-outline">
                  No open slot that day, so the time shown is a placeholder. The desk can set a
                  real time nearer the date.
                </Notice>
              )}
              <Notice tone="teal" icon="phone-portrait-outline">
                It is already in their Queue app, and they have been notified.
              </Notice>
            </View>
          </Card>
        </Body>
        <BottomBar>
          <Btn label="Book another" variant="secondary" icon="add-outline" onPress={() => {
            setDone(null)
            clearPatient()
            setDate('')
            setStartTime(null)
            setReason('')
            setReasonPick(null)
            setHomeAddress('')
          }} />
          <Btn grow label="Done" onPress={onBack} />
        </BottomBar>
      </Screen>
    )
  }

  // ── The form ──────────────────────────────────────────────────────────────
  return (
    <Screen>
      <AppBar title={asDoctor ? 'Book a patient in' : 'Book for a patient'} onBack={onBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          {/* Step one, and the only step until it is answered. */}
          <SectionHead title="Who is it for" calm />
          <Card>
            {!patient ? (
              <View style={{ padding: 14, gap: 12 }}>
                <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink70 }}>
                  Their Patient ID (six characters, like K7M2PQ), their phone number, or the
                  hospital record number.
                </Text>
                {/* One box for all three. A desk types whatever the patient
                    says and should not have to classify it first; the server
                    decides by shape. So no autoCapitalize -- it would not hurt a
                    code, but forcing case on a typed phone number is noise --
                    and the keyboard stays default so both are reachable. */}
                <Field
                  label="Patient ID or phone number"
                  value={code}
                  onChangeText={v => { setCode(v); setLookupError(null) }}
                  placeholder="K7M2PQ or 0803 123 4567"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={24}
                  error={lookupError}
                  onSubmitEditing={find}
                  returnKeyType="search"
                />
                <Btn
                  grow
                  label="Find this patient"
                  icon="search-outline"
                  loading={looking}
                  disabled={code.trim().length < 4}
                  onPress={find}
                />
              </View>
            ) : (
              <>
                <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Initials name={patient.fullName} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 15.5, fontWeight: '700', color: t.q.ink }}>
                      {patient.fullName}
                    </Text>
                    {/* Echo back the identifier that actually matched, so a
                        desk that searched by phone sees the Patient ID too --
                        which is the one worth writing on the card. */}
                    <Mono size={11.5} color={t.q.ink60}>
                      {patient.patientCode
                        ? patient.patientCode
                        : matchedOn === 'patient_number'
                          ? `Record no. ${patient.patientNumber ?? ''}`
                          : ''}
                    </Mono>
                    {!!patient.phone && (
                      <Text style={{ fontSize: 12.5, color: t.q.ink60, marginTop: 1 }}>{patient.phone}</Text>
                    )}
                  </View>
                  <Btn label="Change" variant="ghost" small onPress={clearPatient} />
                </View>
                {!knownHere && (
                  <>
                    <Hair />
                    <View style={{ padding: 14 }}>
                      {/* A patient new to this hospital is ordinary, not an
                          error -- but the missing phone number needs
                          explaining, or the desk reads it as a broken record. */}
                      <Notice tone="blue" icon="information-circle-outline">
                        First visit to this hospital. Their contact details stay with them until
                        they have been seen here.
                      </Notice>
                    </View>
                  </>
                )}
              </>
            )}
          </Card>

          {/* Everything below needs a confirmed person, so it waits for one. */}
          {!!patient && (
            <>
              <SectionHead title="When" calm />
              <Card>
                {/* Two rows, not two pickers. The calendar grid and the strip of
                    half-hour chips were on the screen whether or not anybody was
                    choosing -- the month alone is six rows of squares, so the
                    reason and the doctor were pushed below the fold on a phone.
                    Each is now a line that states its own answer and opens the
                    picker when tapped, which is how every other date field the
                    user meets behaves. */}
                <Row
                  icon="calendar-outline"
                  title="Date"
                  sub={dateValid ? undefined : 'Required'}
                  right={
                    <Text style={{
                      fontSize: 14,
                      fontWeight: dateValid ? '700' : '400',
                      color: dateValid ? t.q.ink : t.q.ink60,
                    }}>
                      {dateValid ? prettyDate(date) : 'Choose'}
                    </Text>
                  }
                  chevron
                  onPress={() => setDateOpen(true)}
                />
                <Hair />
                <Row
                  icon="time-outline"
                  title="Time"
                  right={
                    <Text style={{
                      fontSize: 14,
                      fontWeight: startTime ? '700' : '400',
                      color: startTime ? t.q.ink : t.q.ink60,
                    }}>
                      {startTime ? prettyTime(startTime) : (asDoctor ? 'Choose' : 'Earliest')}
                    </Text>
                  }
                  chevron
                  onPress={() => setTimeOpen(true)}
                />
              </Card>

              <SectionHead title="Details" calm />
              <Card>
                <View style={{ padding: 14, gap: 14 }}>
                  {!asDoctor && doctors.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <CardLabel>Doctor</CardLabel>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {/* Unassigned is a real, useful answer here: the desk
                            books the day now and the morning's roster decides
                            who takes it. Same state a walk-in with no doctor
                            sits in. */}
                        <Chip label="Decide later" on={doctorId == null} onPress={() => setDoctorId(null)} />
                        {doctors.map(d => (
                          <Chip
                            key={d.id}
                            label={d.title ? `${d.title} ${d.full_name}` : d.full_name}
                            on={doctorId === d.id}
                            onPress={() => setDoctorId(d.id)}
                          />
                        ))}
                      </View>
                    </View>
                  )}

                  {!lockedClinicId && clinics.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <CardLabel>Department</CardLabel>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <Chip label="Not set" on={clinicId == null} onPress={() => setClinicId(null)} />
                        {clinics.map(c => (
                          <Chip key={c.id} label={c.name} on={clinicId === c.id} onPress={() => setClinicId(c.id)} />
                        ))}
                      </View>
                    </View>
                  )}

                  <View style={{ gap: 8 }}>
                    <CardLabel>Visit</CardLabel>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {VISIT_TYPES.map(v => (
                        <Chip key={v.key} label={v.label} on={visitType === v.key}
                          onPress={() => setVisitType(v.key)} />
                      ))}
                    </View>
                    {/* Said once, here, rather than leaving a doctor hunting for
                        an in-person option that is deliberately absent. */}
                    {asDoctor && (
                      <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
                        To see a patient in a hospital clinic, the hospital books it — or they
                        reach you by referral.
                      </Text>
                    )}
                  </View>

                  {visitType === 'home_visit' && (
                    <Field
                      label="Address you will visit"
                      value={homeAddress}
                      onChangeText={setHomeAddress}
                      placeholder="12 Awolowo Road, Ikoyi, Lagos"
                      maxLength={300}
                      multiline
                      hint="Confirm this with the patient — you are the one travelling."
                      error={homeAddress.length > 0 && homeAddress.trim().length < 6
                        ? 'That address looks too short'
                        : null}
                    />
                  )}

                  <View style={{ gap: 8 }}>
                    <CardLabel>Priority</CardLabel>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Chip label="Routine" on={urgency === 'routine'} onPress={() => setUrgency('routine')} />
                      <Chip label="Urgent" on={urgency === 'urgent'} onPress={() => setUrgency('urgent')} />
                    </View>
                    {/* Emergency is absent on purpose, and this says why rather
                        than leaving a desk hunting for it. */}
                    <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
                      Someone who needs to be seen now is a walk-in, not a booking — use Add to
                      queue so they get a queue number.
                    </Text>
                  </View>

                  {/* Compulsory, and a list rather than a box. The patient
                      reads this and needs to know whether to fast, bring a card
                      or expect a needle; the clinic needs it to know how long to
                      allow. A free-text field got "checkup" or nothing. */}
                  <View style={{ gap: 8 }}>
                    <CardLabel>Reason for the visit</CardLabel>
                    <Row
                      icon="clipboard-outline"
                      title={reasonPick ?? 'Choose a reason'}
                      titleColor={reasonPick ? undefined : t.q.ink60}
                      sub={reasonPick ? undefined : 'Required'}
                      chevron
                      onPress={() => setReasonOpen(true)}
                    />
                  </View>

                  {/* The optional half. The reason says what kind of visit it
                      is; this says what is specific about this one. */}
                  <Field
                    label="Anything else (optional)"
                    value={reason}
                    onChangeText={setReason}
                    placeholder={reasonPick === 'Vaccination'
                      ? 'Second dose of hepatitis B'
                      : 'Bring the last blood pressure readings'}
                    maxLength={300}
                    multiline
                  />
                </View>
              </Card>

              {!!bookError && (
                <View style={{ paddingHorizontal: 18, paddingTop: 4 }}>
                  <Notice tone="red" icon="alert-circle-outline">{bookError}</Notice>
                </View>
              )}

              <View style={{ height: 8 }} />
            </>
          )}
        </Body>
      </KeyboardAvoidingView>
      {/* The date. The shortcuts live in here with the calendar rather than on
          the screen behind it: "in two weeks" is how a clinician says it and
          counting squares to get there is work, but neither belongs on a form
          nobody is currently filling in. Picking anything closes the sheet --
          there is one decision here and no reason to make it twice. */}
      {dateOpen && (
        <Sheet title="Pick a date" sub="Today or later" onClose={() => setDateOpen(false)}>
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([
                ['Tomorrow', 1],
                ['In a week', 7],
                ['In 2 weeks', 14],
                ['In a month', 30],
              ] as const).map(([label, days]) => {
                const iso = addDays(days)
                return (
                  <Chip
                    key={label}
                    label={label}
                    on={date === iso}
                    onPress={() => { setDate(iso); setDateOpen(false) }}
                  />
                )
              })}
            </View>
            {/* `minDate` is today: this route refuses a past date, and a
                calendar that lets you tap one only to be told no is worse than
                one that never offers it. */}
            <CalendarPicker
              value={date || null}
              onChange={d => { setDate(d); setDateOpen(false) }}
              minDate={todayLocalDate()}
              theme={t}
            />
          </View>
        </Sheet>
      )}

      {timeOpen && (
        <Sheet
          title="Pick a time"
          sub={asDoctor ? 'When you will see them' : 'Or let the desk take the first open slot'}
          onClose={() => setTimeOpen(false)}
        >
          <TimePicker
            value={startTime}
            onChange={v => { setStartTime(v); setTimeOpen(false) }}
            // The hospital path can take the first open slot on the doctor's
            // day; a doctor arranging their own consultation has no slot grid to
            // draw from, so they name the time.
            allowEarliest={!asDoctor}
            label="Time of day"
            hint={asDoctor
              ? 'The patient is told this time.'
              : "Earliest takes the first open slot on that doctor's day."}
          />
        </Sheet>
      )}

      {/* The reason list. A sheet rather than a wrapped grid of thirteen chips:
          the list is long enough to need scanning, and this is the one field on
          the screen the booking cannot go without. */}
      {reasonOpen && (
        <Sheet
          title="Reason for the visit"
          sub={asDoctor ? 'What you will be seeing them about' : 'What the patient is coming in for'}
          onClose={() => setReasonOpen(false)}
        >
          <View>
            {REASONS.map((r, i) => (
              <View key={r}>
                {i > 0 && <Hair />}
                <Row
                  title={r}
                  icon={reasonPick === r ? 'checkmark-circle' : 'ellipse-outline'}
                  iconTone={reasonPick === r ? 'teal' : 'neutral'}
                  onPress={() => { setReasonPick(r); setReasonOpen(false) }}
                />
              </View>
            ))}
          </View>
        </Sheet>
      )}
      {!!patient && (
        <BottomBar>
          <View style={{ flex: 1 }}>
            {/* Names the one thing still missing rather than leaving a dead
                button and no explanation. Date first, since it is the top of
                the form and the likelier omission. */}
            <Text style={{ fontSize: 12.5, color: t.q.ink60 }} numberOfLines={1}>
              {!dateValid ? 'Pick a date'
                : !reasonPick ? 'Choose a reason'
                : !addressOk ? 'Add the address'
                : `${prettyDate(date)}${startTime ? ` · ${prettyTime(startTime)}` : ''}`}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: t.q.ink }}>
              {patient.fullName}
            </Text>
          </View>
          <Btn label="Book it" icon="calendar-outline" loading={booking} disabled={!canBook} onPress={submit} />
        </BottomBar>
      )}
    </Screen>
  )
}
