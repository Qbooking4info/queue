// How long ago something happened, said the way a person would say it.
//
// The crew and fleet screens were printing the server's raw staleness figure
// straight out of seconds_since_ping, so a unit that had not reported since
// October read "6006167s ago". Nobody can divide that in their head, and the
// number it hides -- about seventy days -- is exactly the thing the reader
// needs to notice.
//
// Seconds are deliberately kept for the first minute, and minutes for the
// first hour: during a live run the crew is watching this figure tick, and
// rounding "40s" up to "a minute" would throw away the precision that matters
// there. Past an hour nobody is counting, so the unit widens.

/**
 * A staleness figure in seconds, rendered for a human.
 *
 * Returns null for null, so the caller picks its own word for "no fix yet"
 * ('never', '—', 'not reported'); those read differently per screen and this
 * helper has no business choosing between them.
 */
export function humanAge(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds)) return null
  const s = Math.max(0, Math.round(seconds))

  if (s < 60) return `${s}s ago`

  const mins = Math.round(s / 60)
  if (mins < 60) return `${mins} min ago`

  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`

  const days = Math.round(hours / 24)
  // Past a fortnight the exact day count is noise -- the point has been made.
  if (days <= 14) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return 'over 2 weeks ago'
}
