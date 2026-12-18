// Emergency bed space, shared between the hospital app's screen and its prompt.
//
// The count itself lives on hospitals (beds_free / beds_total, 20261213000003)
// and is written through PATCH /api/hospitals/[id]/bed-space.

/**
 * How often the emergency desk is prompted. The desk picks one; there is no
 * "off" and no seventh option, because a patient in an emergency is shown this
 * count before deciding whether to travel here. 5 h is the ceiling, and the
 * list matches the CHECK constraint on hospitals.bed_space_reminder_minutes.
 */
export const REMINDER_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 10,  label: '10 min' },
  { minutes: 15,  label: '15 min' },
  { minutes: 60,  label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 180, label: '3 hours' },
  { minutes: 300, label: '5 hours' },
]

export const DEFAULT_REMINDER_MINUTES = 15

/** Minutes since a timestamp, or null when there isn't one. */
export function minutesSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = Date.now() - Date.parse(iso)
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 60_000)) : null
}

export function humanMinutes(mins: number | null): string {
  if (mins == null) return '—'
  if (mins < 1) return 'less than a minute'
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  return `${h} h`
}

/** Never reported, or older than the interval this hospital chose. */
export function bedSpaceIsDue(updatedAt: string | null | undefined, reminderMinutes: number): boolean {
  const mins = minutesSince(updatedAt)
  return mins === null || mins >= reminderMinutes
}
