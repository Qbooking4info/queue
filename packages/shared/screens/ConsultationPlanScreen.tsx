import { useState, useCallback } from 'react'
import { View, ActivityIndicator, KeyboardAvoidingView, Platform, TextInput } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Text } from '../components/ui/Typography'
import { useTheme } from '../contexts/ThemeContext'
import { Alert } from '../contexts/AlertContext'
import { supabase } from '../lib/supabase'
import { haptics } from '../lib/haptics'
import { saveConsultationPlan, createCarePlan } from '../lib/api'
import { fmtLocalDate } from '../lib/format'
import {
  getPrescriptions, getTestOrders, addPrescription, addTestOrder,
  cancelPrescription, cancelTestOrder, prescriptionLine,
  type Prescription, type TestOrder, type OrderScope,
} from '../lib/clinical-orders'
import { DIAGNOSES, DRUGS, INVESTIGATIONS, type Diagnosis, type DrugPreset, type Investigation } from '../lib/clinicalCatalog'
import { PickSheet, PickTrigger } from '../components/clinical/PickSheet'
import {
  CarePlanFields, emptyDraft, endsOnFor, durationText, toCreateTasks, draftProblem,
  filledTasks, type CarePlanDraft,
} from '../components/clinical/CarePlanFields'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Collapse, Btn, BottomBar,
  Mono, Notice, Row, Field, Chip, Empty, IconBtn,
} from '../components/q'

interface Props {
  navigation: any
  route: { params: { appointmentId: string; patientName?: string } }
}

const FIELD_MAX = 800

const INVESTIGATION_GROUPS = ['Blood', 'Urine & stool', 'Imaging', 'Cardiac', 'Screening', 'Other'] as const

type Section = 'complaints' | 'history' | 'diagnosis' | 'drugs' | 'tests' | 'care' | 'words'

/**
 * One of the plan's written fields, with its own character count.
 *
 * At module scope, and it matters: declared inside the screen, this was a new
 * component type on every render, so React threw the TextInput away and mounted
 * a replacement after each keystroke -- the field lost focus and the keyboard
 * closed, one character at a time. A component defined in a render body is
 * never the same component twice.
 */
function PlanField({ label, hint, value, onChangeText, minHeight = 96 }: {
  label: string; hint: string; value: string; onChangeText: (v: string) => void; minHeight?: number
}) {
  const { theme: t } = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <CardLabel style={{ flex: 1 }}>{label}</CardLabel>
        <Mono size={11} color={t.q.ink60}>{value.length}/{FIELD_MAX}</Mono>
      </View>
      <TextInput
        value={value}
        onChangeText={v => onChangeText(v.slice(0, FIELD_MAX))}
        placeholder={hint}
        placeholderTextColor={t.q.ink60}
        accessibilityLabel={label}
        multiline
        textAlignVertical="top"
        style={{
          minHeight, borderRadius: 14, borderWidth: 1, borderColor: t.q.line,
          backgroundColor: t.q.field, padding: 12, fontSize: 14, lineHeight: 20, color: t.q.ink,
        }} />
    </View>
  )
}


/**
 * The plan: what happens after the consultation. Reached from every visit now,
 * physical and virtual alike.
 *
 * Four things, in the order a clinician decides them: the diagnosis, the drugs,
 * the investigations, and what the patient does at home. The last of those used
 * to be a separate screen behind a separate row, which meant the care plan was
 * the part that got skipped -- so it is a section here instead, drafted in the
 * same pass and sent by the same button.
 *
 * Collapsible because the whole thing is long and most consultations need two
 * of the four. One section is open at a time, the closed ones keep their count
 * in the heading, and opening one closes the last -- a doctor mid-clinic should
 * be able to see the shape of the plan without scrolling it.
 *
 * Drugs and tests are rows (prescriptions, test_orders -- 20261121000005)
 * rather than prose inside treatment_plan. That is the difference between a
 * patient reading a paragraph and a patient seeing a list they can tick off, a
 * pharmacy being able to mark something dispensed, and a laboratory result
 * having an order to attach itself to.
 *
 * The free-text fields stay, one per section. Not everything a clinician needs
 * to say fits a row, and the reasoning behind a test is not the test's name.
 */
export function ConsultationPlanScreen({ navigation, route }: Props) {
  const { theme: t } = useTheme()
  const { appointmentId, patientName } = route.params

  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [diagnosis,      setDiagnosis]      = useState('')
  const [investigations, setInvestigations] = useState('')
  const [treatmentPlan,  setTreatmentPlan]  = useState('')

  // Required on every visit type. "none" is a legitimate answer -- the point is
  // that the doctor answered, not that there was something to report.
  const [complaints, setComplaints] = useState('')

  // Asked for on home visits and virtual consultations only: in clinic the
  // doctor has the patient's file, at a kitchen table or down a video call
  // they have whatever they ask for now.
  const [visitType, setVisitType] = useState<string | null>(null)
  const [pastHistory, setPastHistory] = useState('')
  const [currentMeds, setCurrentMeds] = useState('')
  const needsHistory = visitType === 'home_visit' || visitType === 'virtual'

  const [scope, setScope] = useState<OrderScope | null>(null)
  const [patientId, setPatientId] = useState<string | null>(null)
  const [drugs, setDrugs] = useState<Prescription[]>([])
  const [tests, setTests] = useState<TestOrder[]>([])
  const [busy, setBusy] = useState(false)

  // Which section is open. Diagnosis first: it is the one every consultation
  // fills, and it is what the drugs and tests below it follow from.
  const [open, setOpen] = useState<Section | null>('complaints')
  const toggle = (s: Section) => { haptics.tap(); setOpen(cur => (cur === s ? null : s)) }

  // Add-a-drug form
  const [showDrug, setShowDrug] = useState(false)
  const [drugName, setDrugName] = useState('')
  const [dose, setDose] = useState('')
  const [frequency, setFrequency] = useState('')
  const [durationDays, setDurationDays] = useState('')

  // Order-a-test form
  const [showTest, setShowTest] = useState(false)
  const [testName, setTestName] = useState('')
  const [testUrgency, setTestUrgency] = useState<'routine' | 'urgent' | 'stat'>('routine')

  // The pick-lists
  const [picking, setPicking] = useState<null | 'diagnosis' | 'drug' | 'test'>(null)

  // The care plan, drafted here and created on send.
  const [care, setCare] = useState<CarePlanDraft>(() => emptyDraft())
  const careTasks = filledTasks(care)
  const careStarted = careTasks.length > 0 || !!care.title.trim()

  // Re-read on focus rather than once on mount: the doctor can leave to check
  // something and come back, and a stale copy would silently overwrite whatever
  // was saved in between.
  useFocusEffect(useCallback(() => {
    let cancelled = false
    ;(async () => {
      const [{ data }, rx, orders] = await Promise.all([
        supabase
          .from('appointments')
          .select('type, diagnosis, investigations, treatment_plan, presenting_complaints, past_history, current_medications, patient_id, hospital_id, doctor_id')
          .eq('id', appointmentId)
          .single(),
        getPrescriptions(appointmentId),
        getTestOrders(appointmentId),
      ])
      if (cancelled) return
      if (data) {
        setVisitType((data as any).type ?? null)
        setComplaints((data as any).presenting_complaints ?? '')
        setPastHistory((data as any).past_history ?? '')
        setCurrentMeds((data as any).current_medications ?? '')
        setDiagnosis((data as any).diagnosis ?? '')
        setInvestigations((data as any).investigations ?? '')
        setTreatmentPlan((data as any).treatment_plan ?? '')
        setPatientId((data as any).patient_id ?? null)
        setScope({
          appointmentId,
          patientId:  (data as any).patient_id ?? null,
          hospitalId: (data as any).hospital_id ?? null,
          doctorId:   (data as any).doctor_id ?? null,
        })
      }
      setDrugs(rx)
      setTests(orders)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [appointmentId]))

  async function reloadOrders() {
    const [rx, orders] = await Promise.all([getPrescriptions(appointmentId), getTestOrders(appointmentId)])
    setDrugs(rx); setTests(orders)
  }

  // Complaints, diagnosis and plan are the record. Everything else is
  // optional, and the server enforces the same three -- this check exists so
  // the doctor is told which field, on the screen, before a round trip.
  const required: { label: string; value: string; section: Section }[] = [
    { label: 'Presenting complaints', value: complaints,    section: 'complaints' },
    { label: 'Diagnosis',             value: diagnosis,     section: 'diagnosis'  },
    { label: 'Plan',                  value: treatmentPlan, section: 'words'      },
  ]

  async function handleSave() {
    const blank = required.filter(f => !f.value.trim())
    if (blank.length) {
      setOpen(blank[0].section)
      haptics.error()
      Alert.alert(
        blank.length > 1 ? 'Some fields are needed' : `${blank[0].label} is needed`,
        `${blank.map(f => f.label).join(', ')} must be filled in. `
          + 'Enter "none" if there is nothing to record.',
      )
      return
    }
    // A half-written care plan is the one thing here that cannot be sent as it
    // is, so it is checked before anything is written rather than after the
    // notes have already gone.
    if (careStarted) {
      const problem = draftProblem(care)
      if (problem) { setOpen('care'); Alert.alert('The care plan is not ready', problem); return }
      if (!patientId) { Alert.alert('Cannot send the care plan', 'This appointment has no patient attached.'); return }
    }

    haptics.tap()
    setSaving(true)

    const { error } = await saveConsultationPlan(appointmentId, {
      presentingComplaints: complaints.trim(),
      diagnosis:            diagnosis.trim(),
      treatmentPlan:        treatmentPlan.trim(),
      investigations:       investigations.trim() || undefined,
      ...(needsHistory ? {
        pastHistory:        pastHistory.trim() || undefined,
        currentMedications: currentMeds.trim() || undefined,
      } : {}),
    })
    if (error) { setSaving(false); Alert.alert('Could not save', error); return }

    if (careStarted && patientId) {
      const starts = new Date()
      const endsOn = endsOnFor(starts, care.duration)
      const res = await createCarePlan({
        patientId,
        title: care.title.trim(),
        condition: care.condition.trim() || diagnosis.trim() || undefined,
        notes: care.notes.trim() || undefined,
        startsOn: fmtLocalDate(starts),
        ...(endsOn ? { endsOn } : {}),
        tasks: toCreateTasks(care),
      })
      setSaving(false)
      if (!res.ok) {
        // The notes are already saved, so say exactly what did and did not go --
        // "could not save" here would read as though the whole plan was lost.
        haptics.error()
        Alert.alert('The care plan did not send',
          `${res.error}\n\nThe diagnosis, drugs and tests are saved. Try the care plan again.`)
        return
      }
      haptics.success()
      Alert.alert('Shared with patient', 'They can see the plan and the care plan in My care now.')
      navigation.goBack()
      return
    }

    setSaving(false)
    haptics.success()
    Alert.alert('Shared with patient', 'They can see this in My care now.')
    navigation.goBack()
  }

  async function saveDrug() {
    if (!scope || !drugName.trim()) return
    setBusy(true)
    const err = await addPrescription(scope, {
      drugName,
      dose,
      frequency,
      durationDays: durationDays ? Number(durationDays.replace(/\D/g, '')) || null : null,
    })
    setBusy(false)
    if (err) { haptics.error(); Alert.alert('Could not add it', err); return }
    haptics.success()
    setDrugName(''); setDose(''); setFrequency(''); setDurationDays(''); setShowDrug(false)
    reloadOrders()
  }

  async function saveTest() {
    if (!scope || !testName.trim()) return
    setBusy(true)
    const err = await addTestOrder(scope, { testName, urgency: testUrgency })
    setBusy(false)
    if (err) { haptics.error(); Alert.alert('Could not order it', err); return }
    haptics.success()
    setTestName(''); setTestUrgency('routine'); setShowTest(false)
    reloadOrders()
  }

  if (loading) {
    return (
      <Screen>
        <AppBar title="Plan" sub={patientName} onBack={() => navigation.goBack()} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.q.primary} />
        </View>
      </Screen>
    )
  }

  const liveDrugs = drugs.filter(p => p.status !== 'cancelled').length
  const liveTests = tests.filter(o => o.status !== 'cancelled').length

  return (
    <KeyboardAvoidingView style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
      <Screen>
        <AppBar title="Plan"
          sub={patientName ? `For ${patientName}` : undefined}
          onBack={() => navigation.goBack()} />

        <Body>
          {/* ── Presenting complaints ── Every visit type, always required. */}
          <Collapse title="Presenting complaints" meta={complaints.trim() ? 'written' : 'needed'}
            open={open === 'complaints'} onToggle={() => toggle('complaints')}>
            <Card>
              <View style={{ padding: 14 }}>
                <PlanField label="What the patient came with"
                  hint='In their own words where you can. Enter "none" if there is nothing.'
                  value={complaints} onChangeText={setComplaints} minHeight={90} />
              </View>
            </Card>
          </Collapse>

          {/* ── History ── Home visits and virtual consultations only: away
              from the clinic there is no file to read, so it gets asked for. */}
          {needsHistory && (
            <Collapse title="History and current medicines"
              meta={pastHistory.trim() || currentMeds.trim() ? 'written' : undefined}
              open={open === 'history'} onToggle={() => toggle('history')}>
              <Card>
                <View style={{ padding: 14, gap: 12 }}>
                  <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink70 }}>
                    {visitType === 'home_visit'
                      ? 'You are seeing this patient away from the clinic, so none of their file is in front of you.'
                      : 'A video call gives you no file and no examination, so take what history you can.'}
                    {' '}Both are optional.
                  </Text>
                  <PlanField label="Past medical and surgical history"
                    hint="Conditions, operations, admissions, allergies"
                    value={pastHistory} onChangeText={setPastHistory} minHeight={90} />
                  <PlanField label="Current medications"
                    hint="What they are already taking, including anything bought over the counter"
                    value={currentMeds} onChangeText={setCurrentMeds} minHeight={90} />
                </View>
              </Card>
            </Collapse>
          )}

          {/* ── Diagnosis ── */}
          <Collapse title="Diagnosis" meta={diagnosis.trim() ? 'written' : 'needed'}
            open={open === 'diagnosis'} onToggle={() => toggle('diagnosis')}>
            <Card>
              <View style={{ padding: 14, gap: 10 }}>
                <PlanField label="Diagnosis" hint="e.g. Uncomplicated malaria — B54"
                  value={diagnosis} onChangeText={setDiagnosis} minHeight={72} />
                <PickTrigger label="Choose from common diagnoses" onPress={() => setPicking('diagnosis')} />
              </View>
            </Card>
          </Collapse>

          {/* ── Medications ── */}
          <Collapse title="Medications" meta={liveDrugs ? `${liveDrugs}` : undefined}
            open={open === 'drugs'} onToggle={() => toggle('drugs')}>
            <Card>
              {drugs.length === 0 && !showDrug ? (
                <Empty icon="medkit-outline" title="Nothing prescribed yet"
                  body="Add each drug separately — the patient sees them as a list, and a pharmacy can mark one dispensed."
                  action="Add a drug" onAction={() => setShowDrug(true)} />
              ) : drugs.map((p, i) => (
                <View key={p.id}>
                  {i > 0 && <Hair />}
                  <Row
                    compact
                    icon="medkit-outline"
                    iconTone={p.status === 'cancelled' ? 'neutral' : 'teal'}
                    dim={p.status === 'cancelled'}
                    title={p.drug_name}
                    sub={prescriptionLine(p) || null}
                    pill={p.status === 'dispensed' ? 'Dispensed' : p.status === 'cancelled' ? 'Cancelled' : undefined}
                    pillTone={p.status === 'dispensed' ? 'green' : 'neutral'}
                    right={p.status === 'prescribed'
                      ? <IconBtn name="close" label={`Cancel ${p.drug_name}`} color={t.q.red}
                          onPress={async () => { await cancelPrescription(p.id); reloadOrders() }} />
                      : undefined} />
                </View>
              ))}
              {showDrug ? (
                <>
                  {drugs.length > 0 && <Hair />}
                  <View style={{ padding: 14, gap: 12 }}>
                    <PickTrigger label="Choose from common medications" onPress={() => setPicking('drug')} />
                    <Field label="Drug" value={drugName} onChangeText={setDrugName} placeholder="e.g. Amoxicillin 500 mg" />
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Field label="Dose" value={dose} onChangeText={setDose} placeholder="500 mg" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Field label="How often" value={frequency} onChangeText={setFrequency} placeholder="Three times daily" />
                      </View>
                    </View>
                    <Field label="For how many days" value={durationDays} onChangeText={setDurationDays}
                      keyboardType="number-pad" placeholder="5" />
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Btn label="Cancel" variant="ghost" onPress={() => setShowDrug(false)} />
                      <View style={{ flex: 1 }}>
                        <Btn grow label="Add to the prescription" loading={busy} disabled={!drugName.trim()} onPress={saveDrug} />
                      </View>
                    </View>
                  </View>
                </>
              ) : drugs.length > 0 && (
                <>
                  <Hair />
                  <View style={{ padding: 14 }}>
                    <Btn label="Add another drug" variant="secondary" icon="add" onPress={() => setShowDrug(true)} />
                  </View>
                </>
              )}
            </Card>
          </Collapse>

          {/* ── Investigations ── */}
          <Collapse title="Investigations" meta={liveTests ? `${liveTests}` : undefined}
            open={open === 'tests'} onToggle={() => toggle('tests')}>
            <Card>
              {tests.length === 0 && !showTest ? (
                <Empty icon="flask-outline" title="Nothing ordered yet"
                  body="An ordered test is one the laboratory can see and attach a result to."
                  action="Order a test" onAction={() => setShowTest(true)} />
              ) : tests.map((o, i) => (
                <View key={o.id}>
                  {i > 0 && <Hair />}
                  <Row
                    compact
                    icon="flask-outline"
                    iconTone={o.status === 'resulted' ? 'green' : o.status === 'cancelled' ? 'neutral' : 'teal'}
                    dim={o.status === 'cancelled'}
                    title={o.test_name}
                    sub={o.urgency === 'routine' ? null : o.urgency === 'stat' ? 'Immediately' : 'Urgent'}
                    pill={o.status === 'resulted' ? 'Resulted'
                      : o.status === 'collected' ? 'Collected'
                      : o.status === 'cancelled' ? 'Cancelled' : 'Ordered'}
                    pillTone={o.status === 'resulted' ? 'green' : o.status === 'cancelled' ? 'neutral' : 'teal'}
                    right={o.status === 'ordered'
                      ? <IconBtn name="close" label={`Cancel ${o.test_name}`} color={t.q.red}
                          onPress={async () => { await cancelTestOrder(o.id); reloadOrders() }} />
                      : undefined} />
                </View>
              ))}
              {showTest ? (
                <>
                  {tests.length > 0 && <Hair />}
                  <View style={{ padding: 14, gap: 12 }}>
                    <PickTrigger label="Choose from common investigations" onPress={() => setPicking('test')} />
                    <Field label="Test" value={testName} onChangeText={setTestName} placeholder="e.g. Full blood count" />
                    <View style={{ gap: 8 }}>
                      <CardLabel>How soon</CardLabel>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {([['routine', 'Routine'], ['urgent', 'Urgent'], ['stat', 'Immediately']] as const).map(([k, label]) => (
                          <Chip key={k} label={label} on={testUrgency === k}
                            onPress={() => { haptics.tap(); setTestUrgency(k) }} />
                        ))}
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Btn label="Cancel" variant="ghost" onPress={() => setShowTest(false)} />
                      <View style={{ flex: 1 }}>
                        <Btn grow label="Order it" loading={busy} disabled={!testName.trim()} onPress={saveTest} />
                      </View>
                    </View>
                  </View>
                </>
              ) : tests.length > 0 && (
                <>
                  <Hair />
                  <View style={{ padding: 14 }}>
                    <Btn label="Order another test" variant="secondary" icon="add" onPress={() => setShowTest(true)} />
                  </View>
                </>
              )}
              <Hair inset={0} />
              <View style={{ padding: 14 }}>
                {/* The reasoning, where the tests it explains are. A list of
                    test names does not say what you are looking for. */}
                <PlanField label="What you are looking for (optional)"
                  hint="Why these tests, and what would change the plan"
                  value={investigations} onChangeText={setInvestigations} minHeight={80} />
              </View>
            </Card>
          </Collapse>

          {/* ── Care plan ── */}
          <Collapse title="Care plan"
            meta={careTasks.length ? `${careTasks.length} activit${careTasks.length === 1 ? 'y' : 'ies'}` : undefined}
            open={open === 'care'} onToggle={() => toggle('care')}>
            <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink60 }}>
                What the patient does at home, and what they record. Sent with the rest of this plan —
                leave it blank if there is nothing to follow.
              </Text>
            </View>
            <CarePlanFields compact value={care} onChange={setCare} />
          </Collapse>

          {/* ── Anything else ── */}
          <Collapse title="Plan" meta={treatmentPlan.trim() ? 'written' : 'needed'}
            open={open === 'words'} onToggle={() => toggle('words')}>
            <Card>
              <View style={{ padding: 14 }}>
                <PlanField label="Treatment plan"
                  hint='What happens next, and anything the sections above do not say. Required.'
                  value={treatmentPlan} onChangeText={setTreatmentPlan} minHeight={120} />
              </View>
            </Card>
          </Collapse>

          <Notice tone="neutral" icon="eye-outline">
            Drugs and tests are saved the moment you add them. The written sections and the care plan
            are sent when you tap below, and you can come back and edit them later.
          </Notice>

          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <Btn label="Skip for now" variant="ghost" disabled={saving} onPress={() => navigation.goBack()} />
          </View>
        </Body>

        <BottomBar meta={
          <Mono size={12} weight="600" color={t.q.ink70}>
            {liveDrugs} drug{liveDrugs === 1 ? '' : 's'} · {liveTests} test{liveTests === 1 ? '' : 's'}
            {careStarted ? ` · ${durationText(care.duration)} plan` : ''}
          </Mono>
        }>
          {/* Deliberately NOT disabled on a blank form: tapping it is how the
              doctor finds out which of the three required fields is missing,
              and a dead button explains nothing. */}
          <Btn grow label="Send to patient" loading={saving} disabled={saving} onPress={handleSave} />
        </BottomBar>
      </Screen>

      {picking === 'diagnosis' && (
        <PickSheet<Diagnosis>
          title="Common diagnoses"
          sub="Fills the field, which stays editable"
          placeholder="Search a diagnosis or ICD-10 code…"
          items={DIAGNOSES}
          codeOf={d => d.code}
          onPick={d => setDiagnosis(`${d.label} — ${d.code}`)}
          onClose={() => setPicking(null)} />
      )}

      {picking === 'drug' && (
        <PickSheet<DrugPreset>
          title="Common medications"
          sub="Fills the dose, how often and for how long — all editable"
          caution="These are the ordinary published adult regimens. Nothing here knows this patient's weight, kidney function, pregnancy status or allergies — read what it fills in before you add it."
          placeholder="Search a drug…"
          items={DRUGS}
          lineOf={d => [[d.dose, d.frequency].filter(Boolean).join(' · '), d.note].filter(Boolean).join(' — ') || null}
          onPick={d => {
            setDrugName(d.label)
            setDose(d.dose)
            setFrequency(d.frequency)
            setDurationDays(d.days != null ? String(d.days) : '')
          }}
          onClose={() => setPicking(null)} />
      )}

      {picking === 'test' && (
        <PickSheet<Investigation>
          title="Common investigations"
          sub="Fills the field, which stays editable"
          placeholder="Search a test…"
          items={INVESTIGATIONS}
          groups={INVESTIGATION_GROUPS}
          groupOf={i => i.group}
          onPick={i => setTestName(i.label)}
          onClose={() => setPicking(null)} />
      )}
    </KeyboardAvoidingView>
  )
}
