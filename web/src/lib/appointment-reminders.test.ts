import { describe, it, expect } from 'vitest'
import { reminderCopy, windowPhrase, type ReminderInput } from './appointment-reminders'

/**
 * What the reminder says.
 *
 * Worth testing rather than eyeballing, because three of these are factual
 * claims made to a patient about their own appointment, and getting one wrong
 * sends somebody to a hospital on the wrong day or at the wrong hour:
 *
 *  - "today"/"tomorrow" must follow the reminder's kind, not the server's clock;
 *  - an arrival WINDOW must not be printed as a single instant, which is what
 *    fills a waiting room at 09:00 for a clinic running until 11;
 *  - somebody who has already answered must not be asked again.
 */

const base: ReminderInput = {
  kind: 'day_of',
  appt_date: '2026-11-29',
  start_time: '09:00:00',
  end_time: '09:30:00',
  hospital_name: 'Lagoon Hospital',
  already_answered: false,
}

describe('windowPhrase', () => {
  it('prints a genuine window as a range', () => {
    expect(windowPhrase('09:00:00', '09:30:00')).toBe('between 09:00 and 09:30')
  })

  it('prints a single time where there is no window', () => {
    expect(windowPhrase('09:00:00', null)).toBe('at 09:00')
  })

  it('does not print a zero-length window as a range', () => {
    // "between 09:00 and 09:00" would read as a bug to the patient.
    expect(windowPhrase('09:00:00', '09:00:00')).toBe('at 09:00')
  })

  it('returns null when the booking has no time at all', () => {
    expect(windowPhrase(null, null)).toBeNull()
    expect(windowPhrase(null, '09:30:00')).toBeNull()
  })

  it('drops seconds', () => {
    expect(windowPhrase('09:05:30', null)).toBe('at 09:05')
  })
})

describe('reminderCopy — on the day', () => {
  const copy = reminderCopy({ ...base, kind: 'day_of' })

  it('says today', () => {
    expect(copy.title).toBe('Your appointment is today')
  })

  it('tells them when to ARRIVE, not when the appointment "is"', () => {
    expect(copy.body).toContain('arrive')
    expect(copy.body).toContain('between 09:00 and 09:30')
  })

  it('names the hospital', () => {
    expect(copy.body).toContain('Lagoon Hospital')
  })

  it('does NOT ask them to confirm — by now only arriving matters', () => {
    expect(copy.body).not.toMatch(/confirm/i)
    expect(copy.body).not.toMatch(/move it/i)
  })

  it('still works for a booking with no time', () => {
    const c = reminderCopy({ ...base, kind: 'day_of', start_time: null, end_time: null })
    expect(c.body).not.toContain('undefined')
    expect(c.body).not.toContain('null')
    expect(c.body).toContain('Lagoon Hospital')
  })
})

describe('reminderCopy — the day before', () => {
  const copy = reminderCopy({ ...base, kind: 't_minus_1' })

  it('says tomorrow', () => {
    expect(copy.title).toBe('Your appointment is tomorrow')
    expect(copy.body).toMatch(/^Tomorrow/)
  })

  it('asks for an answer, and names the alternative to coming', () => {
    expect(copy.body).toMatch(/confirm/i)
    expect(copy.body).toMatch(/move it/i)
  })
})

describe('reminderCopy — two days out', () => {
  const copy = reminderCopy({ ...base, kind: 't_minus_2' })

  it('says two days, and names the actual day', () => {
    expect(copy.title).toBe('Your appointment is in two days')
    // 2026-11-29 is a Sunday.
    expect(copy.body).toContain('Sunday')
  })

  it('asks for an answer', () => {
    expect(copy.body).toMatch(/confirm/i)
  })
})

describe('reminderCopy — somebody who already answered', () => {
  it('is not asked again', () => {
    const copy = reminderCopy({ ...base, kind: 't_minus_1', already_answered: true })
    expect(copy.body).not.toMatch(/confirm you are coming/i)
    expect(copy.body).toMatch(/down as coming/i)
  })

  it('still gets the arrival window', () => {
    const copy = reminderCopy({ ...base, kind: 't_minus_1', already_answered: true })
    expect(copy.body).toContain('between 09:00 and 09:30')
  })

  it('makes no difference on the day, where nothing is asked anyway', () => {
    const asked = reminderCopy({ ...base, kind: 'day_of', already_answered: false })
    const answered = reminderCopy({ ...base, kind: 'day_of', already_answered: true })
    expect(asked).toEqual(answered)
  })
})

describe('reminderCopy — robustness', () => {
  it('never leaks a placeholder for a missing hospital', () => {
    for (const kind of ['t_minus_2', 't_minus_1', 'day_of'] as const) {
      const c = reminderCopy({ ...base, kind, hospital_name: null })
      expect(c.body).not.toMatch(/undefined|null|\bat\s*\./)
      expect(c.title.length).toBeGreaterThan(0)
    }
  })

  it('starts the body with a capital letter in every variant', () => {
    for (const kind of ['t_minus_2', 't_minus_1', 'day_of'] as const) {
      for (const answered of [true, false]) {
        const c = reminderCopy({ ...base, kind, already_answered: answered })
        expect(c.body[0]).toBe(c.body[0].toUpperCase())
      }
    }
  })
})
