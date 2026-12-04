/**
 * The rules a caregiver assignment obeys, stated once.
 *
 * The asymmetry here is the whole safety property, so it lives in one function
 * rather than being re-derived in the two routes that need it:
 *
 *   Either side may propose the link; the OTHER side accepts it.
 *   Only the client may set the scope -- because the wider scope lets the
 *   caregiver write into the client's medical record, and nobody can consent to
 *   that on the client's behalf.
 *   Either side may end it, at any time, with no reason.
 *   A caregiver who invites themselves gets 'monitor' regardless of what they
 *   asked for; the client raises it afterwards if they want to.
 */

export const ASSIGNMENT_SCOPES = ['monitor', 'monitor_record'] as const
export type AssignmentScope = (typeof ASSIGNMENT_SCOPES)[number]

/**
 * Twenty clients. A ceiling rather than a limit: past it, somebody is running
 * an agency through a single personal account, and the app has no model for
 * that -- no staff, no handover, no cover when they are ill.
 */
export const MAX_CLIENTS_PER_CAREGIVER = 20

/** Anything unrecognised becomes watch-only. Never the writable scope by default. */
export function normaliseAssignmentScope(v: unknown): AssignmentScope {
  return ASSIGNMENT_SCOPES.includes(v as AssignmentScope) ? (v as AssignmentScope) : 'monitor'
}

export type AssignmentAction = 'accept' | 'decline' | 'end' | 'scope'

export function mayActOnAssignment(
  action: AssignmentAction,
  side: 'caregiver' | 'client',
  invitedBy: 'caregiver' | 'client',
): { ok: true } | { ok: false; reason: string } {
  switch (action) {
    case 'accept':
    case 'decline':
      // The invited side accepts. Without this check the inviter could accept
      // their own invitation, which would make the whole consent step
      // decorative.
      return side !== invitedBy
        ? { ok: true }
        : { ok: false, reason: 'The other person has to accept this.' }
    case 'end':
      return { ok: true }
    case 'scope':
      return side === 'client'
        ? { ok: true }
        : { ok: false, reason: 'Only the patient can change what their caregiver is allowed to do.' }
  }
}
