import { appointmentPill } from '../appointmentPill'

// The fault this pins: `paid === false` used to be tested ABOVE completed,
// cancelled and no_show, so every closed booking with no payment row rendered
// "Pay to hold". With payment not live, that was almost every booking a patient
// had -- the Past tab was a wall of identical demands to pay for visits already
// attended, cancelled or declined. Each case below is one of those rows.

const TODAY = '2026-11-27'
const PAST = '2026-10-01'
const FUTURE = '2026-12-05'

// No default for `paid`: a default value is applied when `undefined` is passed
// explicitly, so `paid: boolean | undefined = false` quietly turned the
// unanswered-query case into the unpaid case -- and the one test written to
// catch that confusion was the test it broke.
const pill = (
  status: string,
  approval: string | null,
  date: string,
  paid: boolean | undefined,
) => appointmentPill({ status, approval_status: approval, appointment_date: date }, paid, TODAY)

describe('an outcome outranks a request to pay', () => {
  it('says Seen for a completed visit, paid or not', () => {
    expect(pill('completed', 'approved', PAST, false).label).toBe('Seen')
    expect(pill('completed', 'auto_approved', PAST, undefined).label).toBe('Seen')
    expect(pill('completed', 'approved', PAST, true).label).toBe('Seen')
  })

  it('says No show for a missed visit rather than asking for money', () => {
    expect(pill('no_show', 'approved', PAST, false).label).toBe('No show')
  })

  it('does not blame the patient for a visit nobody approved', () => {
    // 7 production rows are exactly this: never decided on, then swept to
    // no_show overnight. "No show" reads as the patient's fault; it was not,
    // and they are owed a refund.
    expect(pill('no_show', 'expired', PAST, false).label).toBe('Not approved')
    expect(pill('no_show', 'pending_approval', PAST, false).label).toBe('Not approved')
    expect(pill('no_show', 'pending_review', PAST, false).label).toBe('Not approved')
  })

  it('still says No show when the booking WAS approved and they did not come', () => {
    expect(pill('no_show', 'approved', PAST, false).label).toBe('No show')
    expect(pill('no_show', 'auto_approved', PAST, false).label).toBe('No show')
  })

  it('distinguishes the three ways a booking ends as cancelled', () => {
    // A patient needs these apart: the hospital said no, nobody said anything
    // at all, or they called it off themselves.
    expect(pill('cancelled', 'rejected', PAST, false).label).toBe('Rejected')
    expect(pill('cancelled', 'expired', PAST, false).label).toBe('Not approved')
    expect(pill('cancelled', 'approved', PAST, false).label).toBe('Cancelled')
  })

  it('gives every outcome its own hue', () => {
    // These were all 'neutral' once, which made colour useless on exactly the
    // tab where the outcome is the only thing being read. One assertion per
    // ending, so a reshuffle that collapses two of them back together fails.
    expect(pill('completed', 'approved', PAST, false).tone).toBe('green')
    expect(pill('cancelled', 'rejected', PAST, false).tone).toBe('red')
    expect(pill('cancelled', 'expired', PAST, false).tone).toBe('blue')
    expect(pill('no_show', 'approved', PAST, false).tone).toBe('plum')
    expect(pill('cancelled', 'approved', PAST, false).tone).toBe('neutral')
  })

  it('leaves no two outcomes sharing a colour', () => {
    const tones = [
      pill('completed', 'approved', PAST, false),
      pill('cancelled', 'rejected', PAST, false),
      pill('no_show', 'expired', PAST, false),
      pill('no_show', 'approved', PAST, false),
      pill('cancelled', 'approved', PAST, false),
    ].map(p => p.tone)
    expect(new Set(tones).size).toBe(tones.length)
  })

  it('does not colour a lapse as a verdict or as a demand', () => {
    // Red is reserved for a decision the hospital made, amber for something the
    // patient must do now. A missed visit is neither.
    const missed = [pill('no_show', 'approved', PAST, false), pill('confirmed', 'approved', PAST, true)]
    for (const p of missed) {
      expect(p.tone).not.toBe('red')
      expect(p.tone).not.toBe('amber')
      expect(p.solid).toBeUndefined()
    }
  })

  it('colours an undecided booking as information, not as a refusal', () => {
    expect(pill('no_show', 'expired', PAST, false).tone).toBe('blue')
    expect(pill('cancelled', 'pending_approval', PAST, false).tone).toBe('blue')
  })

  it('reads the decision even when the status has not caught up', () => {
    expect(pill('confirmed', 'rejected', FUTURE, false).label).toBe('Rejected')
    expect(pill('pending', 'expired', PAST, false).label).toBe('Not approved')
  })
})

describe('a visit in progress', () => {
  it('names where the patient is', () => {
    expect(pill('in_progress', 'approved', TODAY, false).label).toBe('With the doctor')
    expect(pill('checked_in', 'approved', TODAY, false).label).toBe('Checked in')
  })

  it('does not ask an arrived patient to pay to hold a place they are standing in', () => {
    expect(pill('checked_in', 'approved', TODAY, false).label).not.toBe('Pay to hold')
  })
})

describe('waiting on the hospital', () => {
  it('says so, and does not call it a payment problem', () => {
    // Every HMO booking is here by design: unpaid, and sent for approval.
    expect(pill('pending', 'pending_approval', FUTURE, false).label).toBe('Awaiting approval')
    expect(pill('pending', 'pending_review', FUTURE, false).label).toBe('Awaiting approval')
  })
})

describe('a date that has passed with nothing recorded', () => {
  it('says Missed rather than Approved, in the same hue as No show', () => {
    // Missed IS a no-show the overnight sweep has not written down yet, so the
    // colour must not change under the patient at 3am.
    expect(pill('confirmed', 'approved', PAST, true).tone)
      .toBe(pill('no_show', 'approved', PAST, false).tone)
  })

  it('says Missed rather than Approved', () => {
    // process_missed_appointments() closes these out overnight; this is what
    // the row says in between, and "Approved" on a date gone by is a lie.
    expect(pill('confirmed', 'approved', PAST, true).label).toBe('Missed')
    expect(pill('pending', 'auto_approved', PAST, false).label).toBe('Missed')
  })
})

describe('still to come', () => {
  it('says Approved for a confirmed booking', () => {
    expect(pill('confirmed', 'approved', FUTURE, true).label).toBe('Approved')
    expect(pill('confirmed', 'auto_approved', TODAY, true).label).toBe('Approved')
    expect(pill('confirmed', 'approved', FUTURE, true).tone).toBe('green')
  })

  it('is the one place Pay to hold survives: an unpaid hold still to come', () => {
    const p = pill('pending', 'auto_approved', FUTURE, false)
    expect(p.label).toBe('Pay to hold')
    expect(p.solid).toBe(true)
  })

  it('never says Pay to hold while the payment query is still unanswered', () => {
    // Telling someone who has paid that they have not is the worse error, so
    // undefined must not fall into the unpaid branch. It states where the
    // booking stands instead of instructing anyone, and is not solid.
    const p = pill('pending', 'auto_approved', FUTURE, undefined)
    expect(p.label).toBe('Awaiting payment')
    expect(p.solid).toBeUndefined()
  })

  it('shows a settled hold as Approved once payment lands', () => {
    expect(pill('pending', 'auto_approved', FUTURE, true).label).toBe('Approved')
  })
})
