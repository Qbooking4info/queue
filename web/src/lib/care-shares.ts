/**
 * The rules a care-progress share obeys, in one place so the three routes that
 * touch it cannot drift apart.
 *
 * These are the decisions that are not in the database's CHECK constraints
 * because they are policy rather than integrity: how long a share may run, how
 * many a patient may have live at once, and which of the two parties is allowed
 * to change what.
 */

export const SCOPES = ['adherence', 'adherence_readings', 'full'] as const
export type ShareScope = (typeof SCOPES)[number]

export const RELATIONS = ['doctor', 'caregiver', 'patient', 'family', 'other'] as const
export type ShareRelation = (typeof RELATIONS)[number]

/** 90 days unless the patient chooses otherwise: one quarter, one clinic review cycle. */
export const DEFAULT_SHARE_DAYS = 90

/**
 * A year is the ceiling. Not arbitrary: a share that outlives the plan it was
 * made for is one nobody remembers granting, and the renewal prompt is the only
 * moment in the design where the patient is asked again whether they still want
 * this person to be looking.
 */
export const MAX_SHARE_DAYS = 365

/**
 * Ten live shares. Past that, the patient has stopped choosing recipients and
 * started publishing, and nothing else in the design would notice.
 */
export const MAX_ACTIVE_SHARES = 10

/**
 * Anything unrecognised becomes the narrowest scope, never the widest.
 *
 * A malformed or absent scope must fail closed. The opposite default -- falling
 * back to 'full' because it is the most useful -- would turn a client bug, or a
 * stale app version that does not know the field, into a full disclosure of
 * somebody's care plan.
 */
export function normaliseScope(v: unknown): ShareScope {
  return SCOPES.includes(v as ShareScope) ? (v as ShareScope) : 'adherence'
}

export function normaliseRelation(v: unknown): ShareRelation | null {
  return RELATIONS.includes(v as ShareRelation) ? (v as ShareRelation) : null
}

/** Scope order, for deciding whether a change widens or narrows. */
const RANK: Record<ShareScope, number> = { adherence: 0, adherence_readings: 1, full: 2 }

export function widens(from: ShareScope, to: ShareScope): boolean {
  return RANK[to] > RANK[from]
}

/**
 * Who may do what to a share.
 *
 * The asymmetry is the consent model:
 *   - only the patient may widen the scope, because only they can consent to
 *     more of their record being seen;
 *   - the recipient may narrow it (they can decline to look at more than they
 *     need, which is a reasonable thing to let a doctor do);
 *   - either side may end it, with no notice and no reason;
 *   - only the recipient may accept, since accepting is their consent to hold
 *     somebody else's health data.
 */
export function mayAct(
  action: 'accept' | 'decline' | 'revoke' | 'scope' | 'renew',
  side: 'patient' | 'recipient',
  change?: { from: ShareScope; to: ShareScope },
): { ok: true } | { ok: false; reason: string } {
  switch (action) {
    case 'accept':
    case 'decline':
      return side === 'recipient'
        ? { ok: true }
        : { ok: false, reason: 'Only the person you shared with can accept or decline.' }
    case 'revoke':
      return { ok: true }
    case 'renew':
      return side === 'patient'
        ? { ok: true }
        : { ok: false, reason: 'Only the patient can extend a share.' }
    case 'scope':
      if (!change) return { ok: false, reason: 'No scope given.' }
      if (side === 'patient') return { ok: true }
      return widens(change.from, change.to)
        ? { ok: false, reason: 'Only the patient can share more than they already have.' }
        : { ok: true }
  }
}
