import { describe, it, expect } from 'vitest'
import { decideRefund, hoursUntil, REFUND_WINDOW_HOURS } from '@/lib/refund-policy'

/**
 * The refund policy's boundaries.
 *
 * Every case here is somebody's money, and the 24-hour line in particular is
 * the kind of comparison that is wrong by an hour or by an inequality and looks
 * right in review. Pinned, with a fixed `now`, so the tests say the same thing
 * in every timezone and at every time of day.
 *
 * (These assertions were first run through a standalone transpile-and-assert
 * script, because the repo's vitest could not start at all when this was
 * written -- vite 8 against vitest 4, every suite failing with "failed to find
 * the runner". They are kept here as the permanent home.)
 */
const now = new Date('2026-11-26T12:00:00')

const pct = (trigger: 'not_approved' | 'patient_cancelled' | 'hospital_cancelled',
             appointmentDate: string, startTime: string | null) =>
  decideRefund({ trigger, appointmentDate, startTime, now }).pct

describe('decideRefund — rule 1: the booking was never approved', () => {
  it('refunds in full whatever the date, because the patient got nothing', () => {
    expect(pct('not_approved', '2026-11-27', '09:00:00')).toBe(100)
    expect(pct('not_approved', '2026-11-26', '13:00:00')).toBe(100)
    // Even an expired booking whose date has passed: nobody ever decided, so
    // the 24-hour window has nothing to say about it.
    expect(pct('not_approved', '2026-11-20', '09:00:00')).toBe(100)
  })
})

describe('decideRefund — rule 2: the patient cancelled', () => {
  it('refunds in full with at least 24 hours of notice', () => {
    expect(pct('patient_cancelled', '2026-11-28', '12:00:00')).toBe(100)
    expect(pct('patient_cancelled', '2026-11-27', '12:01:00')).toBe(100)
  })

  it('treats exactly 24 hours as enough notice', () => {
    // "at least 24 hours", so the boundary itself is refundable. An
    // off-by-one here charges a patient who gave exactly the notice asked of
    // them.
    expect(pct('patient_cancelled', '2026-11-27', '12:00:00')).toBe(100)
  })

  it('refunds nothing inside the window, down to the minute', () => {
    expect(pct('patient_cancelled', '2026-11-27', '11:59:00')).toBe(0)
    expect(pct('patient_cancelled', '2026-11-26', '14:00:00')).toBe(0)
  })

  it('refunds nothing once the appointment time has passed', () => {
    expect(pct('patient_cancelled', '2026-11-25', '09:00:00')).toBe(0)
  })

  it('says which rule applied, so the patient is never told only "no"', () => {
    expect(decideRefund({
      trigger: 'patient_cancelled', appointmentDate: '2026-11-26', startTime: '14:00:00', now,
    }).reason).toMatch(/less than 24 hours/)
    expect(decideRefund({
      trigger: 'patient_cancelled', appointmentDate: '2026-11-28', startTime: '12:00:00', now,
    }).reason).toMatch(/48 hours before/)
  })
})

describe('decideRefund — the hospital cancels a booking it had accepted', () => {
  it('refunds in full however short the notice', () => {
    // The 24-hour window is a rule about the patient changing their mind.
    // Applying it here would charge someone a fee for the hospital's decision.
    expect(pct('hospital_cancelled', '2026-11-26', '13:00:00')).toBe(100)
  })
})

describe('hoursUntil', () => {
  it('treats a missing start_time as midnight, making the day the deadline', () => {
    expect(pct('patient_cancelled', '2026-11-28', null)).toBe(100)
    // Midnight tomorrow is 12 hours away, so a booking dated tomorrow with no
    // time on it is inside the window. Asserted because it is the one case
    // where a patient might expect a refund and not get one.
    expect(pct('patient_cancelled', '2026-11-27', null)).toBe(0)
  })

  it('measures forwards and backwards from now', () => {
    expect(Math.round(hoursUntil('2026-11-28', '00:00:00', now))).toBe(36)
    expect(Math.round(hoursUntil('2026-11-26', '09:00:00', now))).toBe(-3)
  })

  it('tolerates a start_time carrying seconds', () => {
    expect(Math.round(hoursUntil('2026-11-27', '12:00:30', now))).toBe(24)
  })
})

describe('the window itself', () => {
  it('is 24 hours, and is what the copy quotes', () => {
    expect(REFUND_WINDOW_HOURS).toBe(24)
  })
})
