import {
  bedCounts, bedLabel, bedScore, proximityScore, emergencyScore, rankEmergencyHospitals,
  bedReportIsFresh, BED_REPORT_STALE_HOURS,
} from '../emergencyRanking'

const fresh = () => new Date().toISOString()
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()

describe('bed report freshness', () => {
  it('accepts a report made now', () => {
    expect(bedReportIsFresh(fresh())).toBe(true)
  })

  it('rejects nothing reported, and anything past the window', () => {
    expect(bedReportIsFresh(null)).toBe(false)
    expect(bedReportIsFresh(hoursAgo(BED_REPORT_STALE_HOURS + 1))).toBe(false)
  })
})

describe('bedCounts', () => {
  it('reads the numbers when both are present and recent', () => {
    expect(bedCounts({ beds_free: 2, beds_total: 10, bed_space_updated_at: fresh() }))
      .toEqual({ free: 2, total: 10 })
  })

  it('treats a stale report as no report at all', () => {
    expect(bedCounts({ beds_free: 2, beds_total: 10, bed_space_updated_at: hoursAgo(12) })).toBeNull()
  })

  it('needs both numbers', () => {
    expect(bedCounts({ beds_free: 2, beds_total: null, bed_space_updated_at: fresh() })).toBeNull()
    expect(bedCounts({ beds_free: null, beds_total: 10, bed_space_updated_at: fresh() })).toBeNull()
  })
})

describe('bedLabel', () => {
  it('gives the patient the number, not a word', () => {
    expect(bedLabel({ beds_free: 2, beds_total: 10, bed_space_updated_at: fresh() }))
      .toBe('2 of 10 beds free')
    expect(bedLabel({ beds_free: 200, beds_total: 1000, bed_space_updated_at: fresh() }))
      .toBe('200 of 1000 beds free')
  })

  it('says plainly when the ward is full', () => {
    expect(bedLabel({ beds_free: 0, beds_total: 10, bed_space_updated_at: fresh() }))
      .toBe('No beds free (of 10)')
  })

  it('says nothing at all when nothing was reported', () => {
    expect(bedLabel({})).toBeNull()
  })
})

describe('bedScore', () => {
  it('scores a confirmed full ward zero', () => {
    expect(bedScore({ beds_free: 0, beds_total: 10, bed_space_updated_at: fresh() })).toBe(0)
  })

  it('places "not reported" below any hospital with beds and above one known full', () => {
    const unreported = bedScore({})
    expect(unreported).toBeGreaterThan(bedScore({ beds_free: 0, beds_total: 10, bed_space_updated_at: fresh() }))
    expect(unreported).toBeLessThan(bedScore({ beds_free: 1, beds_total: 10, bed_space_updated_at: fresh() }))
  })

  it('reads 20% of 1000 the same as 20% of 10', () => {
    expect(bedScore({ beds_free: 2, beds_total: 10, bed_space_updated_at: fresh() }))
      .toBe(bedScore({ beds_free: 200, beds_total: 1000, bed_space_updated_at: fresh() }))
  })
})

describe('proximityScore', () => {
  it('falls off with distance and is neutral when unknown', () => {
    expect(proximityScore(0)).toBe(1)
    expect(proximityScore(5)).toBeCloseTo(0.5)
    expect(proximityScore(null)).toBe(0.5)
    expect(proximityScore(15)).toBeLessThan(proximityScore(5))
  })
})

describe('rankEmergencyHospitals', () => {
  const full  = { id: 'full',  beds_free: 0, beds_total: 10, bed_space_updated_at: fresh() }
  const roomy = { id: 'roomy', beds_free: 6, beds_total: 10, bed_space_updated_at: fresh() }

  it('ranks a hospital with beds above a nearer one with none', () => {
    // The whole point of the feature: 0.5 km away and full loses to 10 km away
    // with room, because the patient who is not admitted has lost the time.
    const ranked = rankEmergencyHospitals([full, roomy], h => (h.id === 'full' ? 0.5 : 10))
    expect(ranked.map(h => h.id)).toEqual(['roomy', 'full'])
  })

  it('still keeps the full hospital in the list', () => {
    const ranked = rankEmergencyHospitals([full, roomy], () => 1)
    expect(ranked).toHaveLength(2)
  })

  it('falls back to distance when nobody has reported bed space', () => {
    const a = { id: 'a' }, b = { id: 'b' }
    const ranked = rankEmergencyHospitals([a, b], h => (h.id === 'a' ? 9 : 2))
    expect(ranked.map(h => h.id)).toEqual(['b', 'a'])
  })

  it('prefers the nearer of two equally stocked hospitals', () => {
    const near = { id: 'near', beds_free: 6, beds_total: 10, bed_space_updated_at: fresh() }
    const far  = { id: 'far',  beds_free: 6, beds_total: 10, bed_space_updated_at: fresh() }
    const ranked = rankEmergencyHospitals([far, near], h => (h.id === 'near' ? 1 : 20))
    expect(ranked.map(h => h.id)).toEqual(['near', 'far'])
  })

  it('scores a full hospital at the door below a stocked one 30 km out', () => {
    expect(emergencyScore(full, 0)).toBeLessThan(emergencyScore(roomy, 30))
  })
})
