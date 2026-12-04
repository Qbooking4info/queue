/**
 * Home readings: what each measure is, and how to read and write one.
 *
 * The registry below is the single description of a measure in the app. The
 * prompt that asks for a blood pressure, the keyboard it opens, the graph's
 * axis, the band a value falls in, and the doctor's view of the same series all
 * take their shape from one MEASURES entry. Adding pulse oximetry is therefore
 * an entry here plus a member of the database's CHECK, and nothing else.
 *
 * The bands are NOT a diagnosis and nothing in the app presents them as one.
 * They exist so a graph can shade, and so a prompt can say "that looks high --
 * is it right?" before a transposed digit becomes a data point. Where a figure
 * needs acting on, the app's answer is to tell the patient to contact their
 * clinic, never to interpret.
 */
import { supabase } from './supabase'
import { fmtLocalDate, todayLocalDate } from './format'

export type MeasureKind = 'bp' | 'blood_sugar' | 'weight' | 'temperature' | 'pulse' | 'spo2'
export type ReadingSource = 'patient' | 'caregiver' | 'clinician'

/** How a value sits against the ordinary range. Shading and wording only. */
export type Band = 'low' | 'normal' | 'raised' | 'high'

export interface MeasureField {
  /** 'value' or 'value2' on the row. */
  key: 'value' | 'value2'
  label: string
  placeholder: string
  min: number
  max: number
  /** Decimal places the field accepts and the display uses. */
  dp: 0 | 1
}

export interface Measure {
  kind: MeasureKind
  /** What the patient is asked for. */
  label: string
  /** The shorter form, for a chart axis or a dense row. */
  short: string
  unit: string
  /** Units a patient may legitimately choose between; one entry means no choice. */
  units: string[]
  icon: string
  /** One or two numbers. Only blood pressure takes two. */
  fields: MeasureField[]
  /** Ordinary range, used for shading and for the "does that look right" check. */
  normal: { lo: number; hi: number }
  /** Where the needle has to be before the app says anything at all. */
  concern: { lo: number; hi: number }
  /** Said once, under the field, when the patient is about to enter one. */
  hint: string
}

/**
 * Units are the Nigerian clinical defaults: mg/dL for blood sugar (what a
 * glucometer sold in Lagos reads), Celsius, kilograms. mmol/L is offered for
 * blood sugar alone, because a patient with a meter bought abroad has one and
 * no amount of UI copy will make them convert in their head.
 */
export const MEASURES: Record<MeasureKind, Measure> = {
  bp: {
    kind: 'bp',
    label: 'Blood pressure',
    short: 'BP',
    unit: 'mmHg',
    units: ['mmHg'],
    icon: 'heart-outline',
    fields: [
      { key: 'value',  label: 'Systolic',  placeholder: '120', min: 40, max: 300, dp: 0 },
      { key: 'value2', label: 'Diastolic', placeholder: '80',  min: 20, max: 200, dp: 0 },
    ],
    // Banded on systolic, which is what the graph plots as the line.
    normal:  { lo: 90,  hi: 129 },
    concern: { lo: 85,  hi: 180 },
    hint: 'Sit quietly for five minutes first, arm resting at heart height.',
  },
  blood_sugar: {
    kind: 'blood_sugar',
    label: 'Blood sugar',
    short: 'Sugar',
    unit: 'mg/dL',
    units: ['mg/dL', 'mmol/L'],
    icon: 'water-outline',
    fields: [{ key: 'value', label: 'Reading', placeholder: '95', min: 1, max: 1000, dp: 1 }],
    normal:  { lo: 70,  hi: 140 },
    concern: { lo: 60,  hi: 250 },
    hint: 'Note whether this was before or after eating — it changes what it means.',
  },
  weight: {
    kind: 'weight',
    label: 'Weight',
    short: 'Weight',
    unit: 'kg',
    units: ['kg'],
    icon: 'barbell-outline',
    fields: [{ key: 'value', label: 'Weight', placeholder: '72.5', min: 1, max: 400, dp: 1 }],
    // Weight has no population-wide normal range, so the band is effectively
    // never anything but 'normal'. The trend is the point, not the level.
    normal:  { lo: 1, hi: 400 },
    concern: { lo: 1, hi: 400 },
    hint: 'Same time of day each time, ideally morning, before eating.',
  },
  temperature: {
    kind: 'temperature',
    label: 'Temperature',
    short: 'Temp',
    unit: 'degC',
    units: ['degC'],
    icon: 'thermometer-outline',
    fields: [{ key: 'value', label: 'Temperature', placeholder: '36.8', min: 25, max: 45, dp: 1 }],
    normal:  { lo: 36.1, hi: 37.5 },
    concern: { lo: 35.0, hi: 38.5 },
    hint: 'Under the tongue or in the armpit — be consistent about which.',
  },
  pulse: {
    kind: 'pulse',
    label: 'Pulse',
    short: 'Pulse',
    unit: 'bpm',
    units: ['bpm'],
    icon: 'pulse-outline',
    fields: [{ key: 'value', label: 'Beats per minute', placeholder: '72', min: 20, max: 250, dp: 0 }],
    normal:  { lo: 60,  hi: 100 },
    concern: { lo: 45,  hi: 130 },
    hint: 'Count for a full minute at rest.',
  },
  spo2: {
    kind: 'spo2',
    label: 'Oxygen level',
    short: 'SpO₂',
    unit: '%',
    units: ['%'],
    icon: 'fitness-outline',
    fields: [{ key: 'value', label: 'Oxygen saturation', placeholder: '98', min: 50, max: 100, dp: 0 }],
    normal:  { lo: 95,  hi: 100 },
    concern: { lo: 92,  hi: 100 },
    hint: 'Warm hands, still finger, no nail polish.',
  },
}

export const MEASURE_KINDS = Object.keys(MEASURES) as MeasureKind[]

/** 'degC' is stored, '°C' is read. Unit display never goes through raw column text. */
export function unitLabel(unit: string): string {
  return unit === 'degC' ? '°C' : unit
}

export interface Reading {
  id: string
  patient_id: string
  kind: MeasureKind
  value: number
  value2: number | null
  unit: string
  taken_at: string
  taken_on: string
  note: string | null
  task_id: string | null
  source: ReadingSource
}

/** A blood sugar in mmol/L compared against mg/dL thresholds is off by eighteen. */
const MMOL_TO_MGDL = 18.0156

/** The value the bands are expressed in, whatever the patient entered it in. */
export function inBandUnit(r: Pick<Reading, 'kind' | 'value' | 'unit'>): number {
  if (r.kind === 'blood_sugar' && r.unit === 'mmol/L') return r.value * MMOL_TO_MGDL
  return r.value
}

/**
 * Which band a reading sits in.
 *
 * Four bands rather than two, because "not normal" covers both a value that
 * wants watching and one that wants a phone call, and shading them the same
 * colour trains the patient to ignore both.
 */
export function bandOf(r: Pick<Reading, 'kind' | 'value' | 'unit'>): Band {
  const m = MEASURES[r.kind]
  if (!m) return 'normal'
  const v = inBandUnit(r)
  if (v < m.concern.lo) return 'low'
  if (v > m.concern.hi) return 'high'
  if (v < m.normal.lo) return 'low'
  if (v > m.normal.hi) return 'raised'
  return 'normal'
}

/** The reading as one line: "128/84 mmHg", "6.2 mmol/L". */
export function formatReading(r: Pick<Reading, 'kind' | 'value' | 'value2' | 'unit'>): string {
  const m = MEASURES[r.kind]
  const dp = m?.fields[0]?.dp ?? 0
  const one = Number(r.value).toFixed(dp).replace(/\.0$/, '')
  if (r.kind === 'bp' && r.value2 != null) {
    return `${Math.round(Number(r.value))}/${Math.round(Number(r.value2))} ${unitLabel(r.unit)}`
  }
  return `${one} ${unitLabel(r.unit)}`
}

/**
 * Whether a value is far enough outside the ordinary range to be worth
 * double-checking before it is saved.
 *
 * This is a typo guard, not a clinical alert. A genuinely high blood pressure
 * must still be savable -- the patient confirms and it goes in -- because an app
 * that refuses to record a bad number is an app with no record of the thing
 * that mattered most.
 */
export function needsConfirming(kind: MeasureKind, value: number, unit: string): string | null {
  const m = MEASURES[kind]
  if (!m) return null
  const v = kind === 'blood_sugar' && unit === 'mmol/L' ? value * MMOL_TO_MGDL : value
  if (v < m.concern.lo) return `${formatOne(kind, value)} is lower than usual. Is that right?`
  if (v > m.concern.hi) return `${formatOne(kind, value)} is higher than usual. Is that right?`
  return null
}

function formatOne(kind: MeasureKind, value: number): string {
  const dp = MEASURES[kind]?.fields[0]?.dp ?? 0
  return Number(value).toFixed(dp).replace(/\.0$/, '')
}

// ── reading and writing ──────────────────────────────────────────────────────

export interface ReadingInput {
  kind: MeasureKind
  value: number
  value2?: number | null
  unit?: string
  note?: string | null
  taskId?: string | null
  takenAt?: Date
}

/**
 * Save one reading and return its id, so a care-plan tick can point at it.
 *
 * patientId is passed rather than derived, because a caregiver records against
 * their client. RLS decides whether that is allowed; this function does not
 * pretend to.
 */
export async function saveReading(
  patientId: string,
  input: ReadingInput,
): Promise<{ id: string } | { error: string }> {
  const m = MEASURES[input.kind]
  if (!m) return { error: 'Unknown measurement.' }

  const unit = input.unit && m.units.includes(input.unit) ? input.unit : m.unit
  const at = input.takenAt ?? new Date()

  for (const f of m.fields) {
    const v = f.key === 'value' ? input.value : input.value2
    if (v == null || !Number.isFinite(v)) return { error: `Enter a ${f.label.toLowerCase()}.` }
    if (v < f.min || v > f.max) {
      return { error: `${f.label} must be between ${f.min} and ${f.max}.` }
    }
  }
  if (input.kind === 'bp' && (input.value2 ?? 0) >= input.value) {
    return { error: 'The top number must be higher than the bottom one.' }
  }

  const { data, error } = await supabase
    .from('patient_readings')
    .insert({
      patient_id: patientId,
      kind: input.kind,
      value: input.value,
      // Sent as null rather than omitted: the table's CHECK requires value2 to
      // be null for every measure but blood pressure, and an undefined would
      // leave a stale value behind on an upsert path later.
      value2: m.fields.length > 1 ? (input.value2 ?? null) : null,
      unit,
      taken_at: at.toISOString(),
      taken_on: fmtLocalDate(at),
      note: input.note?.trim()?.slice(0, 500) || null,
      task_id: input.taskId ?? null,
    } as never)
    .select('id')
    .single()

  if (error || !data) {
    // PostgREST answers a missing table with "Could not find the table
    // 'public.patient_readings' in the schema cache", which reached patients
    // verbatim when they tried to record a vital. That is a sentence about our
    // deployment, shown to somebody holding a blood-pressure cuff. Translated
    // here, at the one place every caller goes through, rather than in each
    // screen's catch.
    if (missingReadingsTable(error)) {
      return {
        error: 'Recording vitals is not switched on yet. Your reading was not saved — '
          + 'write it down and your clinic can enter it.',
      }
    }
    return { error: error?.message ?? 'Could not save that reading.' }
  }
  return { id: (data as { id: string }).id }
}

/**
 * Is this the error you get when `patient_readings` does not exist?
 *
 * PostgREST reports a missing relation as PGRST205 with a message naming the
 * table and the schema cache. Matched on both the code and the text because the
 * code is the reliable half and the text is the readable half, and different
 * PostgREST versions have moved between them.
 */
function missingReadingsTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === 'PGRST205' || error.code === '42P01') return true
  const m = (error.message ?? '').toLowerCase()
  return m.includes('patient_readings') && (m.includes('schema cache') || m.includes('does not exist'))
}

/** One measure's series for a patient, oldest first, ready to plot. */
export async function getReadingSeries(
  patientId: string,
  kind: MeasureKind,
  days = 30,
): Promise<Reading[]> {
  const from = new Date()
  from.setDate(from.getDate() - (days - 1))
  const { data } = await supabase
    .from('patient_readings')
    .select('id, patient_id, kind, value, value2, unit, taken_at, taken_on, note, task_id, source')
    .eq('patient_id', patientId)
    .eq('kind', kind)
    .gte('taken_on', fmtLocalDate(from))
    .order('taken_at', { ascending: true })
  return ((data ?? []) as unknown as Reading[]).map(coerce)
}

/**
 * The latest reading of every measure the patient has ever recorded.
 *
 * One query ordered descending, then first-wins per kind: six separate
 * `limit(1)` queries would be six round trips on a connection that may be on
 * 2G, for a tile that shows at most six numbers.
 */
export async function getLatestReadings(patientId: string): Promise<Partial<Record<MeasureKind, Reading>>> {
  const { data } = await supabase
    .from('patient_readings')
    .select('id, patient_id, kind, value, value2, unit, taken_at, taken_on, note, task_id, source')
    .eq('patient_id', patientId)
    .order('taken_at', { ascending: false })
    .limit(200)

  const out: Partial<Record<MeasureKind, Reading>> = {}
  for (const row of ((data ?? []) as unknown as Reading[])) {
    if (!out[row.kind]) out[row.kind] = coerce(row)
  }
  return out
}

/**
 * Postgres `numeric` arrives as a string over PostgREST, so arithmetic on it
 * silently concatenates. Coerced once here rather than at every call site.
 */
function coerce(r: Reading): Reading {
  return { ...r, value: Number(r.value), value2: r.value2 == null ? null : Number(r.value2) }
}

/** Today's readings of one measure, to show what has already been entered. */
export async function getTodayReadings(patientId: string, kind: MeasureKind): Promise<Reading[]> {
  const { data } = await supabase
    .from('patient_readings')
    .select('id, patient_id, kind, value, value2, unit, taken_at, taken_on, note, task_id, source')
    .eq('patient_id', patientId)
    .eq('kind', kind)
    .eq('taken_on', todayLocalDate())
    .order('taken_at', { ascending: true })
  return ((data ?? []) as unknown as Reading[]).map(coerce)
}

export async function deleteReading(id: string): Promise<string | null> {
  const { error } = await supabase.from('patient_readings').delete().eq('id', id)
  return error?.message ?? null
}

// ── the trend, for a sentence rather than a chart ─────────────────────────────

/**
 * The direction of travel over a series, as a figure a screen can state.
 *
 * Compares the mean of the most recent third against the mean of the oldest
 * third rather than first-against-last, because a single outlier at either end
 * of a blood-pressure series would otherwise decide the whole trend. Null when
 * there is too little to say, which is most of the first week.
 */
export function trendOf(series: Reading[]): { delta: number; direction: 'up' | 'down' | 'flat' } | null {
  if (series.length < 4) return null
  const n = Math.max(2, Math.floor(series.length / 3))
  const mean = (xs: Reading[]) => xs.reduce((s, r) => s + inBandUnit(r), 0) / xs.length
  const first = mean(series.slice(0, n))
  const last = mean(series.slice(-n))
  const delta = last - first
  // A threshold proportional to the range, so "flat" means flat for that
  // measure: 2 mmHg is noise, 2 °C is a fever.
  const m = MEASURES[series[0].kind]
  const span = m.normal.hi - m.normal.lo
  const eps = Math.max(0.01, span * 0.04)
  return { delta, direction: delta > eps ? 'up' : delta < -eps ? 'down' : 'flat' }
}
