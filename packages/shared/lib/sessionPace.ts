/**
 * How far behind a clinic session is running.
 *
 * The 2026-11-30 doctor handoff puts "+25 over" in three places -- on the
 * session bar, as a figure in the queue's stat strip, and in the queue's bottom
 * bar -- so the arithmetic lives here rather than in any one screen. Three
 * copies of a projection that disagree by a minute would be worse than not
 * showing it.
 *
 * It is a PROJECTION, not a measurement: at the current pace, with this many
 * people still waiting, the session will finish this many minutes past its
 * closing time. Every caller must say "at today's pace" or equivalent next to
 * it, because a doctor who reads it as a fact and tells a patient "25 minutes"
 * has been let down by us, not by the maths.
 */
export interface PaceInput {
  /** The hospital's closing time for today, "14:00". */
  closesAt: string | null | undefined
  /** Median seconds per consult for this doctor, or null if never measured. */
  avgConsultSecs: number | null | undefined
  /** People actually present and not yet seen. Booked-but-absent are excluded
   *  by the caller: they may not turn up, and padding the projection with
   *  people who are not in the building overstates it. */
  waiting: number
  /** Injected so this is testable and so every caller on a screen shares one
   *  clock with the session bar beside it. */
  now?: Date
}

/**
 * Minutes past closing time, or null when there is nothing honest to say.
 *
 * Returns null -- not 0 -- when the pace is unknown, the hospital has set no
 * closing time, or nobody is waiting. A 0 would be drawn as "+0 over", which
 * claims a measurement we have not made.
 */
export function sessionOverrunMinutes({ closesAt, avgConsultSecs, waiting, now = new Date() }: PaceInput): number | null {
  if (!closesAt || !avgConsultSecs || avgConsultSecs <= 0 || waiting <= 0) return null

  const [h, m] = closesAt.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  const closeMins = h * 60 + m

  const nowMins = now.getHours() * 60 + now.getMinutes()
  // A session already past its closing time is measured from now, not from the
  // close: the people still in the corridor are the overrun, and adding the
  // minutes already lost would double-count them.
  const finishMins = Math.max(nowMins, 0) + (waiting * avgConsultSecs) / 60
  const over = Math.round(finishMins - closeMins)

  // Under a quarter of an hour is inside the noise of a median consult time.
  // Showing "+3 over" invites a precision this cannot support.
  return over >= 15 ? over : null
}
