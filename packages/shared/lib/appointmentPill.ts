/**
 * What one word on a patient's appointment row should say.
 *
 * Shared, because two screens draw this pill -- the Appointments list and the
 * home card -- and they had drifted into two orderings of the same branches.
 * One of those orderings was wrong in a way that made the whole list useless:
 * `paid === false` was tested BEFORE `completed`, `cancelled` and `no_show`, so
 * any closed booking with no payment row on it rendered as "Pay to hold". With
 * payment not yet live, that was almost every booking a patient had, and the
 * Past tab read as a wall of identical demands to pay for visits that had
 * already happened, been cancelled, or been declined months ago.
 *
 * The rule the ordering now follows: **an outcome outranks a request.** Once a
 * booking has ended -- seen, missed, cancelled, declined -- that is the only
 * thing worth saying about it, whatever its payment row looks like. Asking
 * someone to pay to hold a visit they have already attended is not a cosmetic
 * bug; it is the app contradicting the patient's own memory.
 *
 * Colour carries the same rule. Every outcome gets its own hue, because how a
 * booking ended is the one thing a patient scans the Past tab for, and four
 * different endings drawn as the same grey chip told them nothing:
 *
 *   Seen           green    the visit happened
 *   Rejected       red      the hospital decided against it
 *   Not approved   blue     nobody decided; informational, not a refusal
 *   No show        plum     the one hue nothing else uses, so it reads at a
 *                           glance without borrowing red (a verdict) or amber
 *                           (act now) -- the app records a lapse, it does not
 *                           scold. Plum, not violet: violet sat too close to
 *                           the blue above it, and those two are the pair a
 *                           patient must never confuse
 *   Cancelled      grey     called off by agreement; the only quiet one left,
 *                           which is what makes grey mean something again
 *
 * "Pay to hold" survives in exactly one place: a booking still to come that is
 * genuinely unpaid. Under the payment-first flow that means `pending`, since
 * payment is what promotes a hold to `confirmed` -- so it is the status, not
 * the absence of a payment row, that is load-bearing.
 */
/**
 * The kit's pill palette. Declared here rather than in components/q/kit.tsx
 * because the vocabulary is decided here and this module must stay free of
 * react-native; the kit re-exports this type.
 *
 * Each outcome below gets its own hue. They were all `neutral` at first, which
 * made the one thing a patient scans the list for -- how a booking ended --
 * the one thing the colour did not tell them: Seen, Cancelled, No show and Not
 * approved were four different facts drawn as the same grey chip.
 */
export type PillTone = 'teal' | 'green' | 'amber' | 'red' | 'blue' | 'plum' | 'neutral'

export interface AppointmentPill {
  label: string
  tone: PillTone
  /** Filled rather than tinted: used only where the patient must look. */
  solid?: boolean
}

interface PillInput {
  status: string
  approval_status?: string | null
  appointment_date: string
}

/**
 * @param paid  Whether a successful payment exists. `undefined` means the
 *              payments query has not answered yet, and must never render as
 *              "Pay to hold" -- telling someone who has paid that they have
 *              not is the worse of the two errors.
 * @param today Local date as `YYYY-MM-DD`, passed in so this stays pure.
 */
export function appointmentPill(
  a: PillInput,
  paid: boolean | undefined,
  today: string,
): AppointmentPill {
  const approval = a.approval_status
  const isPast = a.appointment_date < today

  // ── 1. Outcomes. Final, and they outrank everything below. ──────────────
  //
  // A visit that happened is the one fact nothing else can override.
  if (a.status === 'completed') return { label: 'Seen', tone: 'green' }

  // A booking the hospital turned down.
  if (approval === 'rejected') return { label: 'Rejected', tone: 'red' }

  // A booking that ended without anyone ever deciding on it. This is checked
  // BEFORE no_show on purpose: in production, 7 of these rows are `no_show`
  // with `expired` approval -- bookings the hospital never approved, which the
  // overnight sweep then marked as missed. Labelling those "No show" blames the
  // patient for a visit they were never cleared to attend, and they are owed a
  // refund for it besides.
  //
  // `expired` is final on its own: it means the window to decide closed, so the
  // booking is not approved and never will be, whatever its status still says.
  if (approval === 'expired') return { label: 'Not approved', tone: 'blue' }
  //
  // Still undecided, but the booking has ended anyway -- so it ended without a
  // decision, which is the same outcome by a different route.
  if ((approval === 'pending_approval' || approval === 'pending_review')
      && (a.status === 'cancelled' || a.status === 'no_show')) {
    return { label: 'Not approved', tone: 'blue' }
  }

  if (a.status === 'no_show') return { label: 'No show', tone: 'plum' }
  // Cancelled stays grey, and is now the only label that is: a booking called
  // off by agreement is the one outcome with nothing to report. Grey earns its
  // place by being the quiet one in a list of coloured chips, which it could
  // not be while four other outcomes shared it.
  if (a.status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' }

  // ── 2. Live right now, in the building. ─────────────────────────────────
  if (a.status === 'in_progress') return { label: 'With the doctor', tone: 'teal', solid: true }
  if (a.status === 'checked_in') return { label: 'Checked in', tone: 'teal' }

  // ── 3. Waiting on the hospital to decide. ───────────────────────────────
  if (approval === 'pending_approval' || approval === 'pending_review') {
    return { label: 'Awaiting approval', tone: 'amber', solid: true }
  }

  // ── 4. The day came and went with nothing recorded. ─────────────────────
  // process_missed_appointments() closes these out as no_show overnight, so
  // this is what the row says in between. "Missed" rather than a cheerful
  // "Approved" on a date that has already passed.
  if (isPast) return { label: 'Missed', tone: 'plum' }

  // ── 5. Still to come. ───────────────────────────────────────────────────
  // `pending` is an unpaid hold: payment is what confirms a booking, so a
  // booking that has not reached `confirmed` has not been paid for. The only
  // exception is HMO, which is unpaid by design and is caught at (3) above,
  // because it is always sent for approval.
  if (a.status === 'pending') {
    // Three-way on purpose. `undefined` is "the payments query has not come
    // back yet", and a demand is the one thing it must not become: a solid
    // amber "Pay to hold" shown to someone who has already paid is worse than
    // a moment of vagueness. So an unknown payment states where the booking
    // stands without instructing anyone, and sharpens once the query lands.
    if (paid === true) return { label: 'Approved', tone: 'green' }
    if (paid === false) return { label: 'Pay to hold', tone: 'amber', solid: true }
    return { label: 'Awaiting payment', tone: 'amber' }
  }
  if (a.status === 'confirmed') return { label: 'Approved', tone: 'green' }

  return { label: a.status.replace(/_/g, ' '), tone: 'neutral' }
}
