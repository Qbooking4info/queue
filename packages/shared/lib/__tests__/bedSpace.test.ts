import {
  REMINDER_OPTIONS, DEFAULT_REMINDER_MINUTES, minutesSince, humanMinutes, bedSpaceIsDue,
} from '../bedSpace'

describe('reminder intervals', () => {
  it('offers exactly the six the desk may choose, capped at 5 hours', () => {
    expect(REMINDER_OPTIONS.map(o => o.minutes)).toEqual([10, 15, 60, 120, 180, 300])
  })

  it('has no "off" option, by design', () => {
    expect(REMINDER_OPTIONS.some(o => o.minutes === 0)).toBe(false)
    expect(REMINDER_OPTIONS.every(o => o.minutes > 0)).toBe(true)
  })

  it('defaults to one of the allowed intervals', () => {
    expect(REMINDER_OPTIONS.map(o => o.minutes)).toContain(DEFAULT_REMINDER_MINUTES)
  })
})

describe('minutesSince', () => {
  it('is null when nothing was ever reported', () => {
    expect(minutesSince(null)).toBeNull()
    expect(minutesSince(undefined)).toBeNull()
  })

  it('counts whole minutes back', () => {
    expect(minutesSince(new Date(Date.now() - 30 * 60_000).toISOString())).toBe(30)
  })
})

describe('humanMinutes', () => {
  it('reads as minutes under an hour and hours above', () => {
    expect(humanMinutes(0)).toBe('less than a minute')
    expect(humanMinutes(45)).toBe('45 min')
    expect(humanMinutes(150)).toBe('2 h')
    expect(humanMinutes(null)).toBe('—')
  })
})

describe('bedSpaceIsDue', () => {
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

  it('is due when nothing has ever been reported', () => {
    expect(bedSpaceIsDue(null, 15)).toBe(true)
  })

  it('is due once the count ages past the chosen interval', () => {
    expect(bedSpaceIsDue(minsAgo(16), 15)).toBe(true)
    expect(bedSpaceIsDue(minsAgo(5), 15)).toBe(false)
  })

  it('respects a longer interval the desk chose', () => {
    expect(bedSpaceIsDue(minsAgo(120), 300)).toBe(false)
    expect(bedSpaceIsDue(minsAgo(301), 300)).toBe(true)
  })
})
