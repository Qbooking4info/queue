/**
 * Which bookings an approval decision may still be made on.
 *
 * A booking awaiting approval is normally 'pending'; the rest are here because
 * the guard this replaces excluded only 'cancelled' and 'completed', and
 * narrowing it further would be a behaviour change rather than a fix.
 *
 * 'no_show' is the one that matters. It was NOT excluded before, and the nightly
 * sweep marks a missed booking 'no_show' without touching approval_status -- so
 * approving one of those flipped a booking weeks past its date back to
 * 'confirmed' and told the patient it had been approved.
 */
export const APPROVABLE_STATUSES = ['pending', 'confirmed', 'checked_in', 'in_progress'] as const

/**
 * The approval states a human can still act on. 'expired' is terminal: the
 * booking closed, or its date went by, with nobody deciding.
 */
export const OPEN_APPROVAL = 'pending_approval'

/** Postgrest's `in` filter wants a parenthesised list, not an array. */
export const APPROVABLE_STATUS_FILTER = `(${APPROVABLE_STATUSES.join(',')})`

/**
 * Is there still an approval decision to make on this booking?
 *
 * The predicate behind every "waiting for approval" count and banner. It has to
 * test BOTH columns. `approval_status` alone was the reported bug: a booking the
 * patient cancelled, or one the nightly sweep marked `no_show`, kept its
 * undecided `approval_status`, so the figure went on reporting work nobody could
 * do -- staff who tried were correctly refused, and the number did not move.
 *
 * Mirrors packages/shared/lib/approval.ts for the mobile apps. Keep them in step.
 */
export function isAwaitingDecision(
  a: { approval_status?: string | null; status?: string | null },
): boolean {
  return a.approval_status === OPEN_APPROVAL
    && APPROVABLE_STATUSES.includes(a.status as typeof APPROVABLE_STATUSES[number])
}
