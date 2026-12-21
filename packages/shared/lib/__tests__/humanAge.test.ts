import { humanAge } from '../humanAge'

describe('humanAge', () => {
  it('has no opinion when there is no figure', () => {
    expect(humanAge(null)).toBeNull()
    expect(humanAge(undefined)).toBeNull()
    expect(humanAge(NaN)).toBeNull()
  })

  it('keeps seconds through the first minute, where a crew is watching it tick', () => {
    expect(humanAge(0)).toBe('0s ago')
    expect(humanAge(8)).toBe('8s ago')
    expect(humanAge(59)).toBe('59s ago')
  })

  it('widens to minutes, then hours', () => {
    expect(humanAge(60)).toBe('1 min ago')
    expect(humanAge(240)).toBe('4 min ago')
    expect(humanAge(3600)).toBe('1 h ago')
    expect(humanAge(7200)).toBe('2 h ago')
  })

  it('widens to days, and stops counting after a fortnight', () => {
    expect(humanAge(86_400)).toBe('1 day ago')
    expect(humanAge(172_800)).toBe('2 days ago')
    expect(humanAge(14 * 86_400)).toBe('14 days ago')
    expect(humanAge(30 * 86_400)).toBe('over 2 weeks ago')
  })

  it('renders the figure that sent me looking: a unit silent since October', () => {
    // This printed "6006167s ago" on the crew screen.
    expect(humanAge(6_006_167)).toBe('over 2 weeks ago')
  })

  it('treats a negative figure (clock skew) as just now, not as the future', () => {
    expect(humanAge(-5)).toBe('0s ago')
  })
})
