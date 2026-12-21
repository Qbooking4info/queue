// Ranking emergency hospitals: proximity AND bed space, not proximity alone.
//
// Asked for directly: "Even if the facility is very close to the client, as long as
// there's no bed space, that hospital will not rank very high." The nearest hospital
// is the wrong answer when its emergency ward is full -- the patient arrives, is not
// admitted, and has lost the time. So bed space is weighted slightly above distance,
// and a confirmed zero sinks a hospital below a reporting one several kilometres out.
//
// It never *removes* anything. A patient may still pick a full hospital (first aid may
// be given as capacity allows) -- that path is gated on an explicit acknowledgement in
// EmergencyBookingScreen instead.

import type { BedSpaceStatus } from './api'

export interface RankableHospital {
  latitude?: number | null
  longitude?: number | null
  beds_free?: number | null
  beds_total?: number | null
  bed_space_status?: BedSpaceStatus | null
  bed_space_updated_at?: string | null
}

export interface Coords { latitude: number; longitude: number }

/**
 * A reported count older than this is treated as not reported at all.
 *
 * Deliberately absolute rather than read from the hospital's own reminder
 * interval: bed_space_reminder_minutes is the hospital's internal operating
 * setting and is not granted to patients (20261213000004).
 */
export const BED_REPORT_STALE_HOURS = 6

export function bedReportIsFresh(updatedAt: string | null | undefined): boolean {
  if (!updatedAt) return false
  const ms = Date.now() - new Date(updatedAt).getTime()
  return ms >= 0 && ms <= BED_REPORT_STALE_HOURS * 3600_000
}

/** Free beds, and the ward total, when both were reported recently enough to show. */
export function bedCounts(h: RankableHospital): { free: number; total: number } | null {
  if (h.beds_free == null || h.beds_total == null || h.beds_total <= 0) return null
  if (!bedReportIsFresh(h.bed_space_updated_at)) return null
  return { free: h.beds_free, total: h.beds_total }
}

/** "2 of 10 beds free", or null when this hospital has not reported. */
export function bedLabel(h: RankableHospital): string | null {
  const c = bedCounts(h)
  if (!c) return null
  return c.free === 0 ? `No beds free (of ${c.total})` : `${c.free} of ${c.total} beds free`
}

/**
 * 0 (confirmed full) to 1 (comfortable).
 *
 * A hospital that has not reported scores 0.45, which sits deliberately between the
 * two: above one known to be full, below even the scarcest hospital that has actually
 * answered. Not knowing is not the same as being full, and it must not be better than
 * having a bed, or the incentive runs the wrong way -- a hospital would rank higher by
 * saying nothing than by honestly reporting its last free bed.
 *
 * The bands are the same proportions the published word uses (20261121000004), so a
 * hospital's rank and the word patients read never disagree.
 */
export const UNREPORTED_BED_SCORE = 0.45

export function bedScore(h: RankableHospital): number {
  const c = bedCounts(h)
  if (!c) return UNREPORTED_BED_SCORE
  if (c.free === 0) return 0
  const fraction = c.free / c.total
  if (fraction > 0.30) return 1      // 'enough'
  if (fraction > 0.10) return 0.7    // 'limited'
  return 0.5                         // 'very_limited' -- still above not knowing
}

/** 1 at the door, 0.5 at 5 km, 0.25 at 15 km. 0.5 when distance is unknown. */
export function proximityScore(km: number | null): number {
  if (km == null) return 0.5
  return 1 / (1 + Math.max(0, km) / 5)
}

export const BED_WEIGHT = 0.55
export const DISTANCE_WEIGHT = 0.45

export function emergencyScore(h: RankableHospital, km: number | null): number {
  return BED_WEIGHT * bedScore(h) + DISTANCE_WEIGHT * proximityScore(km)
}

/**
 * Sort a list of emergency-capable hospitals best-first.
 *
 * `distance` returns km from the patient, or null where it cannot be worked out
 * (no location fix, or a hospital with no coordinates). Ties break on distance so
 * the order is stable and sensible when nobody has reported bed space.
 */
export function rankEmergencyHospitals<T extends RankableHospital>(
  hospitals: T[],
  distance: (h: T) => number | null,
): (T & { _km: number | null; _score: number })[] {
  return hospitals
    .map(h => {
      const _km = distance(h)
      return { ...h, _km, _score: emergencyScore(h, _km) }
    })
    .sort((a, b) =>
      b._score - a._score ||
      (a._km ?? Number.POSITIVE_INFINITY) - (b._km ?? Number.POSITIVE_INFINITY))
}
