import { composeName, nameProblem, splitName, EMPTY_NAME } from '../personName'

describe('composeName', () => {
  it('joins first, middle and last in reading order', () => {
    expect(composeName({ first: 'Adaeze', middle: 'Chidinma', last: 'Okonkwo' }))
      .toBe('Adaeze Chidinma Okonkwo')
  })

  it('drops the middle name cleanly when it was not given', () => {
    expect(composeName({ first: 'Adaeze', middle: '', last: 'Okonkwo' })).toBe('Adaeze Okonkwo')
    // No double space -- this string is printed on cards and referral letters.
    expect(composeName({ first: 'Adaeze', middle: '   ', last: 'Okonkwo' })).toBe('Adaeze Okonkwo')
  })

  it('trims what the user typed', () => {
    expect(composeName({ first: ' Funmi ', middle: '', last: ' Adebayo ' })).toBe('Funmi Adebayo')
  })
})

describe('nameProblem', () => {
  it('requires a first and a last name, but never a middle one', () => {
    expect(nameProblem({ first: 'Adaeze', middle: '', last: 'Okonkwo' })).toBeNull()
    expect(nameProblem({ first: '', middle: '', last: 'Okonkwo' })).toMatch(/first name/i)
    expect(nameProblem({ first: 'Adaeze', middle: '', last: '' })).toMatch(/last name/i)
    expect(nameProblem(EMPTY_NAME)).toMatch(/first name/i)
  })

  it('does not accept whitespace as a name', () => {
    expect(nameProblem({ first: '  ', middle: '', last: 'Okonkwo' })).toMatch(/first name/i)
  })
})

describe('splitName', () => {
  it('reads a stored full_name back into the three fields', () => {
    expect(splitName('Adaeze Chidinma Okonkwo'))
      .toEqual({ first: 'Adaeze', middle: 'Chidinma', last: 'Okonkwo' })
    expect(splitName('Funmi Adebayo')).toEqual({ first: 'Funmi', middle: '', last: 'Adebayo' })
  })

  it('keeps every middle word when there is more than one', () => {
    expect(splitName('Ngozi Amara Chinwe Eze'))
      .toEqual({ first: 'Ngozi', middle: 'Amara Chinwe', last: 'Eze' })
  })

  it('puts a lone word in first name, not surname', () => {
    expect(splitName('Okonkwo')).toEqual({ first: 'Okonkwo', middle: '', last: '' })
  })

  it('survives empty, missing and messy input', () => {
    expect(splitName('')).toEqual(EMPTY_NAME)
    expect(splitName(null)).toEqual(EMPTY_NAME)
    expect(splitName(undefined)).toEqual(EMPTY_NAME)
    expect(splitName('  Adaeze   Okonkwo  ')).toEqual({ first: 'Adaeze', middle: '', last: 'Okonkwo' })
  })

  it('round-trips through composeName', () => {
    for (const full of ['Adaeze Chidinma Okonkwo', 'Funmi Adebayo', 'Ngozi Amara Chinwe Eze']) {
      expect(composeName(splitName(full))).toBe(full)
    }
  })
})
