import { matches, filterList, groupBy, DIAGNOSES, DRUGS, INVESTIGATIONS, ACTIVITIES, ACTIVITY_GROUPS } from '../clinicalCatalog'

describe('matches', () => {
  it('matches on the label, case-insensitively', () => {
    expect(matches({ label: 'Uncomplicated malaria' }, 'MALARIA')).toBe(true)
  })

  it('matches on the hidden search words', () => {
    expect(matches({ label: 'Essential hypertension', search: 'high blood pressure htn' }, 'htn')).toBe(true)
  })

  it('matches on the code', () => {
    expect(matches({ label: 'Essential hypertension', code: 'I10' }, 'i10')).toBe(true)
  })

  it('needs every term, in any order', () => {
    const item = { label: 'Amoxicillin/Clavulanate 625 mg', search: 'augmentin co-amoxiclav' }
    expect(matches(item, 'amox 625')).toBe(true)
    expect(matches(item, '625 amox')).toBe(true)
    expect(matches(item, 'amox 500')).toBe(false)
  })

  it('treats an empty query as everything', () => {
    expect(matches({ label: 'anything' }, '   ')).toBe(true)
  })
})

describe('filterList', () => {
  it('returns the list untouched for an empty query', () => {
    expect(filterList(DIAGNOSES, '')).toBe(DIAGNOSES)
  })

  it('narrows to the matching rows', () => {
    const hits = filterList(DRUGS, 'paracetamol')
    expect(hits).toHaveLength(1)
    expect(hits[0].label).toContain('Paracetamol')
  })
})

describe('groupBy', () => {
  it('keeps the given group order and drops empty groups', () => {
    const got = groupBy(
      [{ g: 'b' }, { g: 'a' }, { g: 'b' }],
      ['a', 'b', 'c'] as const as unknown as ('a' | 'b' | 'c')[],
      x => x.g as 'a' | 'b' | 'c',
    )
    expect(got.map(x => x.group)).toEqual(['a', 'b'])
    expect(got[1].items).toHaveLength(2)
  })
})

// The catalogue is data a prescriber reads off a phone mid-consultation, so the
// shape it is read through is worth asserting: a row missing a dose or carrying
// a group the picker does not render is a blank line in a drug list.
describe('the catalogue itself', () => {
  it('gives every drug a dose and a frequency', () => {
    const bad = DRUGS.filter(d => !d.dose.trim() || !d.frequency.trim())
    expect(bad.map(d => d.label)).toEqual([])
  })

  it('gives every diagnosis an ICD-10 code', () => {
    const bad = DIAGNOSES.filter(d => !/^[A-Z]\d{2}(\.\d+)?$/.test(d.code))
    expect(bad.map(d => `${d.label} (${d.code})`)).toEqual([])
  })

  it('uses no label twice, in any list', () => {
    for (const list of [DIAGNOSES, DRUGS, INVESTIGATIONS, ACTIVITIES]) {
      const labels = list.map(x => x.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })

  it('puts every activity in a group the picker renders', () => {
    const stray = ACTIVITIES.filter(a => !ACTIVITY_GROUPS.includes(a.group))
    expect(stray.map(a => a.label)).toEqual([])
  })

  it('keeps every label short enough for the server to accept', () => {
    // /api/care-plans caps a task title at 160 characters and a plan title at
    // 120; nothing here should ever be the reason a save is rejected.
    const long = ACTIVITIES.filter(a => a.label.length > 160)
    expect(long).toEqual([])
  })
})
