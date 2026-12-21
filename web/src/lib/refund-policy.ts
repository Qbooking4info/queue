/**
 * The refund policy as pure arithmetic: no database, no processor, no imports.
 *
 * Split out from refunds.ts so it can be read, reasoned about and tested on its
 * own. refunds.ts does the money; this file decides whether any should move,
 * and it is the half that is worth being certain about -- every branch here is
 * a sum of somebody's money.
 */
/**
 * The refund policy, in one place, because it decides where money goes.
 *
 * Payment is taken before a booking exists, so almost every booking in the
 * system has been paid for. That makes "when does the money come back?" a
 * policy rather than an edge case, and the policy is deliberately narrow:
 *
 *   1. The booking was never approved -- the hospital rejected it, or let it
 *      expire undecided. The patient did everything right and got nothing, so
 *      they get all of it back.
 *   2. The patient cancelled at least 24 hours before the appointment. That is
 *      enough notice for the hospital to give the slot to someone else.
 *
 * Nothing else is refundable. Cancelling inside 24 hours, or not turning up,
 * costs the fee -- the slot was held and could not be refilled. A no-show is
 * not refunded but is not nothing either: mark_no_show gives the patient 48
 * hours to rebook the same visit without paying again, which is a credit, not
 * a refund, and lives in the appointment route rather than here.
 *
 * A hospital cancelling a booking it had already approved is treated as case 1.
 * The patient did nothing wrong, and charging them for the hospital changing
 * its plans would be indefensible whatever the notice. That is an inference
 * from the two stated rules rather than one of them -- written here so it is
 * visible, not assumed silently.
 */
export const REFUND_WINDOW_HOURS = 24

export type RefundTrigger =
  /** Rejected, or expired without a decision. */
  | 'not_approved'
  /** The patient cancelled. The 24-hour window applies to this one only. */
  | 'patient_cancelled'
  /** The hospital cancelled a booking it had already approved. */
  | 'hospital_cancelled'

export interface RefundDecision {
  /** 100 or 0. There is no partial refund in this policy. */
  pct: 0 | 100
  /** Shown to the patient, and written to payments.refund_reason. */
  reason: string
  /** Hours of notice given, for the patient_cancelled case. Else null. */
  hoursNotice: number | null
}

/**
 * Hours between now and the start of the appointment.
 *
 * start_time can be null on a booking with no fixed arrival time, in which case
 * the day itself is the deadline and the appointment is treated as starting at
 * midnight -- the earliest moment it could begin, which is the reading that
 * does not quietly favour either side.
 */
export function hoursUntil(
  appointmentDate: string,
  startTime: string | null,
  now: Date = new Date(),
): number {
  const time = (startTime ?? '00:00:00').slice(0, 8).padEnd(8, '0')
  const at = new Date(`${appointmentDate}T${time}`)
  return (at.getTime() - now.getTime()) / 3_600_000
}

export function decideRefund(args: {
  trigger: RefundTrigger
  appointmentDate: string
  startTime: string | null
  now?: Date
}): RefundDecision {
  if (args.trigger === 'not_approved') {
    return { pct: 100, reason: 'The booking was not approved', hoursNotice: null }
  }
  if (args.trigger === 'hospital_cancelled') {
    return { pct: 100, reason: 'The hospital cancelled this booking', hoursNotice: null }
  }

  const notice = hoursUntil(args.appointmentDate, args.startTime, args.now)
  if (notice >= REFUND_WINDOW_HOURS) {
    return {
      pct: 100,
      reason: `Cancelled ${Math.floor(notice)} hours before the appointment`,
      hoursNotice: notice,
    }
  }
  return {
    pct: 0,
    reason: notice >= 0
      ? `Cancelled less than ${REFUND_WINDOW_HOURS} hours before the appointment`
      : 'Cancelled after the appointment time had passed',
    hoursNotice: notice,
  }
}

