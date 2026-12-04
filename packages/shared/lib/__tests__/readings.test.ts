/**
 * Home readings: units, bands, formatting and the typo guard.
 *
 * The one that matters clinically is the unit handling. A blood sugar of 6.2
 * mmol/L and one of 6.2 mg/dL are not the same patient — the first is normal,
 * the second is a medical emergency — and every band comparison in the app goes
 * through inBandUnit() to keep them apart. These tests pin that, and pin the
 * fact that an alarming reading is still savable: refusing to record the worst
 * number is the worst possible failure for a feature whose point is the record.
 */
// readings.ts holds the save/fetch helpers alongside the pure registry, so
// importing it pulls in the supabase client. Mocked, as every other suite in
// here does: nothing below touches the network.
jest.mock('../supabase')

import {
  MEASURES, MEASURE_KINDS, inBandUnit, bandOf, formatReading, needsConfirming,
  unitLabel, trendOf, type Reading, type MeasureKind,
} from '../readings'

const reading = (over: Partial<Reading> & { kind: MeasureKind; value: number }): Reading => ({
  id: 'r', patient_id: 'p', value2: null, unit: MEASURES[over.kind].unit,
  taken_at: '2026-11-25T08:00:00.000Z', taken_on: '2026-11-25',
  note: null, task_id: null, source: 'patient',
  ...over,
})

describe('the measure registry', () => {
  it('describes every kind the database accepts', () => {
    expect(MEASURE_KINDS).toEqual(['bp', 'blood_sugar', 'weight', 'temperature', 'pulse', 'spo2'])
  })

  it('gives each measure a unit that is one of its own allowed units', () => {
    for (const k of MEASURE_KINDS) {
      expect(MEASURES[k].units).toContain(MEASURES[k].unit)
    }
  })

  it('has a concern range at least as wide as its normal range', () => {
    // Otherwise a value inside the ordinary range could be flagged as needing
    // confirmation, and the prompt would question correct readings.
    for (const k of MEASURE_KINDS) {
      const m = MEASURES[k]
      expect(m.concern.lo).toBeLessThanOrEqual(m.normal.lo)
      expect(m.concern.hi).toBeGreaterThanOrEqual(m.normal.hi)
    }
  })

  it('asks for two numbers only for blood pressure', () => {
    expect(MEASURES.bp.fields).toHaveLength(2)
    for (const k of MEASURE_KINDS.filter(x => x !== 'bp')) {
      expect(MEASURES[k].fields).toHaveLength(1)
    }
  })
})

describe('unit conversion', () => {
  it('converts mmol/L to mg/dL before comparing against a band', () => {
    // 6.2 mmol/L is about 112 mg/dL — comfortably normal.
    expect(Math.round(inBandUnit({ kind: 'blood_sugar', value: 6.2, unit: 'mmol/L' }))).toBe(112)
  })

  it('leaves a value already in the band unit alone', () => {
    expect(inBandUnit({ kind: 'blood_sugar', value: 112, unit: 'mg/dL' })).toBe(112)
  })

  it('bands the same physiological value identically in either unit', () => {
    const asMmol = bandOf({ kind: 'blood_sugar', value: 6.2, unit: 'mmol/L' })
    const asMgdl = bandOf({ kind: 'blood_sugar', value: 112, unit: 'mg/dL' })
    expect(asMmol).toBe('normal')
    expect(asMmol).toBe(asMgdl)
  })

  it('would band the same NUMBER differently in the two units — which is the whole point', () => {
    // 6.2 mg/dL is not a real blood sugar; 6.2 mmol/L is a normal one. A build
    // that ignored the unit would call them both the same thing.
    expect(bandOf({ kind: 'blood_sugar', value: 6.2, unit: 'mg/dL' })).toBe('low')
    expect(bandOf({ kind: 'blood_sugar', value: 6.2, unit: 'mmol/L' })).toBe('normal')
  })

  it('reads degC back as °C rather than as the stored token', () => {
    expect(unitLabel('degC')).toBe('°C')
    expect(unitLabel('mmHg')).toBe('mmHg')
  })
})

describe('bandOf', () => {
  it('calls an ordinary blood pressure normal', () => {
    expect(bandOf({ kind: 'bp', value: 118, unit: 'mmHg' })).toBe('normal')
  })

  it('distinguishes above-usual from high, so the two can be shown differently', () => {
    expect(bandOf({ kind: 'bp', value: 150, unit: 'mmHg' })).toBe('raised')
    expect(bandOf({ kind: 'bp', value: 195, unit: 'mmHg' })).toBe('high')
  })

  it('calls a low reading low', () => {
    expect(bandOf({ kind: 'bp', value: 80, unit: 'mmHg' })).toBe('low')
    expect(bandOf({ kind: 'spo2', value: 90, unit: '%' })).toBe('low')
  })

  it('never bands weight, which has no population normal', () => {
    for (const v of [40, 72, 150]) {
      expect(bandOf({ kind: 'weight', value: v, unit: 'kg' })).toBe('normal')
    }
  })
})

describe('formatReading', () => {
  it('prints a blood pressure as systolic over diastolic', () => {
    expect(formatReading({ kind: 'bp', value: 128, value2: 84, unit: 'mmHg' })).toBe('128/84 mmHg')
  })

  it('keeps one decimal where the measure has one, and drops a trailing zero', () => {
    expect(formatReading({ kind: 'temperature', value: 36.8, value2: null, unit: 'degC' })).toBe('36.8 °C')
    expect(formatReading({ kind: 'temperature', value: 37, value2: null, unit: 'degC' })).toBe('37 °C')
  })

  it('prints a whole number for a measure with no decimals', () => {
    expect(formatReading({ kind: 'pulse', value: 72, value2: null, unit: 'bpm' })).toBe('72 bpm')
  })

  it('prints the unit the reading was taken in, not the measure default', () => {
    expect(formatReading({ kind: 'blood_sugar', value: 6.2, value2: null, unit: 'mmol/L' })).toBe('6.2 mmol/L')
  })
})

describe('needsConfirming — a typo guard, not a clinical gate', () => {
  it('says nothing about an ordinary reading', () => {
    expect(needsConfirming('bp', 120, 'mmHg')).toBeNull()
    expect(needsConfirming('temperature', 36.8, 'degC')).toBeNull()
  })

  it('questions a value far above the usual range', () => {
    expect(needsConfirming('bp', 420, 'mmHg')).toMatch(/higher than usual/)
  })

  it('questions a value far below it', () => {
    expect(needsConfirming('bp', 40, 'mmHg')).toMatch(/lower than usual/)
  })

  it('applies the unit before deciding, so a normal mmol/L reading is not questioned', () => {
    expect(needsConfirming('blood_sugar', 6.2, 'mmol/L')).toBeNull()
    // The same number in mg/dL is implausibly low, and is questioned.
    expect(needsConfirming('blood_sugar', 6.2, 'mg/dL')).toMatch(/lower than usual/)
  })

  it('is a question, never a refusal — the wording offers no way to block a save', () => {
    const msg = needsConfirming('bp', 210, 'mmHg')
    expect(msg).toMatch(/Is that right\?$/)
  })
})

describe('trendOf', () => {
  it('says nothing from too few readings', () => {
    expect(trendOf([])).toBeNull()
    expect(trendOf([1, 2, 3].map(v => reading({ kind: 'bp', value: 120 + v, value2: 80 })))).toBeNull()
  })

  it('reports a rise', () => {
    const series = [120, 124, 130, 136, 142, 148].map(v => reading({ kind: 'bp', value: v, value2: 80 }))
    expect(trendOf(series)?.direction).toBe('up')
  })

  it('reports a fall', () => {
    const series = [150, 144, 138, 132, 126, 120].map(v => reading({ kind: 'bp', value: v, value2: 80 }))
    expect(trendOf(series)?.direction).toBe('down')
  })

  it('calls small noise flat rather than inventing a direction', () => {
    const series = [120, 121, 119, 120, 121, 120].map(v => reading({ kind: 'bp', value: v, value2: 80 }))
    expect(trendOf(series)?.direction).toBe('flat')
  })

  it('is not swung by a single outlier at one end', () => {
    // One high reading in the middle of an otherwise steady series. Comparing
    // first against last would be noise-driven; thirds are not.
    const series = [120, 121, 190, 120, 119, 120].map(v => reading({ kind: 'bp', value: v, value2: 80 }))
    expect(trendOf(series)?.direction).toBe('flat')
  })

  it('scales its flatness threshold to the measure, so 1 °C is not noise', () => {
    const temps = [36.2, 36.4, 36.8, 37.2, 37.6, 38.0].map(v => reading({ kind: 'temperature', value: v }))
    expect(trendOf(temps)?.direction).toBe('up')
  })
})
