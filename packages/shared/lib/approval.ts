/**
 * Approval state, as the apps need to reason about it.
 *
 * `approval_status` and `status` are independent columns. A booking awaiting
 * review is `status = 'pending'`, `approval_status = 'pending_approval'`;
 * `status` itself never holds that string. Screens that conflate the two end up
 * either offering an action the server will refuse or hiding one it would allow.
 *
 * Kept in step with web/src/lib/appointment-checkin.ts (the server-side gate)
 * and web/src/lib/approval.ts (which approvals a human can still act on).
 */

/**
 * An approval nobody has granted. A booking in one of these states must not
 * reach the queue: checking it in puts a patient in front of a doctor on the
 * strength of a request that was never accepted.
 *
 * `expired` is in this list, and that is the whole reason this file exists.
 * Before `20261124000001` the state did not exist, so no caller had to consider
 * it. That migration's cron closes out an approval whose date simply went by --
 * leaving `status = 'pending'` with `approval_status = 'expired'` -- and
 * `status = 'pending'` is checked-in-able. So an undecided booking became
 * queueable the moment it expired, which is backwards.
 */
export const UNAPPROVED_FOR_QUEUE = ['pending_approval', 'pending_review', 'expired', 'rejected']

/** Approval states a human can still decide on. `expired` and `rejected` are terminal. */
export const DECIDABLE_APPROVAL = 'pending_approval'

/** Statuses a booking can still be approved or declined from. */
export const APPROVABLE_STATUSES = ['pending', 'confirmed', 'checked_in', 'in_progress']

/**
 * Is there still an approval decision to make on this booking?
 *
 * The predicate behind every "waiting for approval" count. It has to test BOTH
 * columns. `approval_status` alone was the bug the hospital reported: a booking
 * the patient cancelled, or one the nightly sweep marked `no_show`, kept its
 * undecided `approval_status`, so the figure went on reporting work that could
 * not be done -- staff who tried were told the booking was no longer awaiting
 * approval, and the number did not move.
 *
 * Several surfaces had each invented their own version of this
 * (`status !== 'cancelled'`, or no status test at all), which is why the same
 * booking could be counted on the dashboard and absent from the list the
 * dashboard sent you to.
 */
export function isAwaitingDecision(
  a: { approval_status?: string | null; status?: string | null },
): boolean {
  return a.approval_status === DECIDABLE_APPROVAL && APPROVABLE_STATUSES.includes(a.status ?? '')
}

/** Why the queue is closed to this booking, in words for the person at the desk. */
export function unapprovedReason(approvalStatus: string | null | undefined): string | null {
  switch (approvalStatus) {
    case 'pending_approval':
    case 'pending_review':
      return 'This booking is still waiting to be approved. Approve it first, then check the patient in.'
    case 'expired':
      return 'This booking closed without anyone approving it, so it cannot be checked in. '
        + 'Book the patient in again as a walk-in, or reschedule it to today.'
    case 'rejected':
      return 'This booking was declined and cannot be checked in.'
    default:
      return null
  }
}
