import {
  OWNERSHIP_OPTIONS, OWNERSHIP_VALUES, OWNERSHIP_GROUPS,
  ownershipLabel, ownershipProblem, asksOwnerContact, ownershipOption,
} from '../hospitalOwnership'

describe('ownership vocabulary', () => {
  it('keeps every value the old five-value CHECK allowed', () => {
    // 20260828000003 shipped these; existing production rows hold them, so
    // dropping one would orphan a real hospital's record.
    for (const legacy of ['private', 'federal', 'state', 'mission', 'ngo']) {
      expect(OWNERSHIP_VALUES).toContain(legacy)
    }
  })

  it('covers the cases that used to be forced into "private"', () => {
    expect(OWNERSHIP_VALUES).toContain('company')  // employer-run clinic
    expect(OWNERSHIP_VALUES).toContain('school')   // institution-run clinic
  })

  it('has the full public tier, not just federal and state', () => {
    expect(OWNERSHIP_VALUES).toContain('lga')
    expect(OWNERSHIP_VALUES).toContain('military')
  })

  it('uses unique values and assigns every option to a listed group', () => {
    expect(new Set(OWNERSHIP_VALUES).size).toBe(OWNERSHIP_VALUES.length)
    for (const o of OWNERSHIP_OPTIONS) expect(OWNERSHIP_GROUPS).toContain(o.group)
  })

  it('shows every group at least one option, so no heading renders empty', () => {
    for (const g of OWNERSHIP_GROUPS) {
      expect(OWNERSHIP_OPTIONS.some(o => o.group === g)).toBe(true)
    }
  })
})

describe('asksOwnerContact', () => {
  it('never asks a government facility who owns it', () => {
    for (const v of ['federal', 'state', 'lga', 'military']) {
      expect(asksOwnerContact(v)).toBe(false)
    }
  })

  it('asks the categories that do have a proprietor', () => {
    for (const v of ['private', 'company', 'school', 'mission', 'ngo']) {
      expect(asksOwnerContact(v)).toBe(true)
    }
  })

  it('asks nothing for an unset or unknown value', () => {
    expect(asksOwnerContact(null)).toBe(false)
    expect(asksOwnerContact(undefined)).toBe(false)
    expect(asksOwnerContact('nonsense')).toBe(false)
  })
})

describe('ownershipProblem', () => {
  it('requires a choice', () => {
    expect(ownershipProblem(null)).toMatch(/who runs/i)
    expect(ownershipProblem('')).toMatch(/who runs/i)
    expect(ownershipProblem('made-up')).toMatch(/who runs/i)
  })

  it('accepts every legal value', () => {
    for (const v of OWNERSHIP_VALUES) expect(ownershipProblem(v)).toBeNull()
  })
})

describe('labels', () => {
  it('resolves a label for each value and null for anything else', () => {
    for (const v of OWNERSHIP_VALUES) expect(ownershipLabel(v)).toBeTruthy()
    expect(ownershipLabel('made-up')).toBeNull()
    expect(ownershipLabel(null)).toBeNull()
    expect(ownershipOption('company')?.label).toMatch(/company/i)
  })
})
