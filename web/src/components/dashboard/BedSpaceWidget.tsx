'use client'
import { useState, useEffect } from 'react'
import { AlertTriangle, BedDouble } from 'lucide-react'

export const OPTIONS = ['enough', 'limited', 'very_limited', 'none'] as const
export type BedSpaceStatus = typeof OPTIONS[number] | 'unknown'

export const STATUS_META: Record<BedSpaceStatus, { label: string; color: string }> = {
  enough:       { label: 'Enough space',  color: 'text-[var(--success)] border-[var(--success-border)] bg-[var(--success-bg)]' },
  limited:      { label: 'Limited',       color: 'text-[var(--warning)] border-[var(--warning-border)] bg-[var(--warning-bg)]' },
  very_limited: { label: 'Very limited',  color: 'text-orange-400 border-orange-500/30 bg-orange-500/10' },
  none:         { label: 'No space',      color: 'text-[var(--danger)] border-[var(--danger-border)] bg-[var(--danger-bg)]' },
  unknown:      { label: 'Not set yet',   color: 'text-[var(--text-muted)] border-[var(--border-med)] bg-[var(--row-alt)]' },
}

// The desk chooses how often it is asked. There is deliberately no "off": a patient
// in an emergency is shown this number before deciding whether to travel here, so a
// hospital that stops answering is worse than one that never started.
export const REMINDER_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 10,  label: '10 min' },
  { minutes: 15,  label: '15 min' },
  { minutes: 60,  label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 180, label: '3 hours' },
  { minutes: 300, label: '5 hours' },
]

export const DEFAULT_REMINDER_MINUTES = 15

export function minutesAgo(iso: string | null): number | null {
  if (!iso) return null
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
}

/** Due for a refresh: never reported, or older than the interval this hospital chose. */
export function bedSpaceDue(updatedAt: string | null, reminderMinutes: number): boolean {
  const elapsed = minutesAgo(updatedAt)
  return elapsed === null || elapsed >= reminderMinutes
}

/** "2 of 10 free" -- the number, not a word. null until the desk has reported. */
export function describeBeds(free: number | null, total: number | null): string | null {
  if (free === null || free === undefined || total === null || total === undefined) return null
  return `${free} of ${total} free`
}

export interface BedSpaceState {
  beds_free: number | null
  beds_total: number | null
  bed_space_status: BedSpaceStatus
  bed_space_updated_at: string | null
  bed_space_reminder_minutes: number
}

// Two numbers, not four words. "Limited" is 3 beds at a 10-bed clinic and 300 at a
// 1000-bed one, and the person deciding whether to drive here needs the number.
// hospitals.bed_space_status is still derived from these by trigger (20261213000003),
// so the patient app, crew app and dispatch ranking all keep reading what they read.
export function BedSpaceWidget({
  hospitalId, initialFree, initialTotal, initialUpdatedAt,
  initialStatus, initialReminderMinutes, onChange, onSaved, compact,
}: {
  hospitalId: string
  initialFree: number | null
  initialTotal: number | null
  initialUpdatedAt: string | null
  initialStatus?: string
  initialReminderMinutes?: number
  onChange?: (state: BedSpaceState) => void
  /** Fired only after a successful count save -- what dismisses the reminder. */
  onSaved?: () => void
  /** Drop the heading and the surrounding card (the reminder draws its own). */
  compact?: boolean
}) {
  const [status,    setStatus]    = useState<BedSpaceStatus>((initialStatus as BedSpaceStatus) ?? 'unknown')
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [free,      setFree]      = useState(initialFree  === null || initialFree  === undefined ? '' : String(initialFree))
  const [total,     setTotal]     = useState(initialTotal === null || initialTotal === undefined ? '' : String(initialTotal))
  const [reminder,  setReminder]  = useState(initialReminderMinutes ?? DEFAULT_REMINDER_MINUTES)
  const [saving,    setSaving]    = useState(false)
  const [error,     setError]     = useState<string | null>(null)
  const [, forceTick] = useState(0)

  useEffect(() => {
    const t = setInterval(() => forceTick(n => n + 1), 15000)
    return () => clearInterval(t)
  }, [])

  const elapsed = minutesAgo(updatedAt)
  const due = bedSpaceDue(updatedAt, reminder)

  async function patch(body: Record<string, unknown>): Promise<BedSpaceState | null> {
    const res = await fetch(`/api/hospitals/${hospitalId}/bed-space`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(payload?.error?.message ?? payload?.message ?? 'Could not update — try again')
      return null
    }
    setStatus(payload.bed_space_status)
    setUpdatedAt(payload.bed_space_updated_at)
    if (payload.beds_free  !== undefined) setFree(String(payload.beds_free))
    if (payload.beds_total !== undefined) setTotal(String(payload.beds_total))
    if (payload.bed_space_reminder_minutes) setReminder(payload.bed_space_reminder_minutes)
    onChange?.(payload as BedSpaceState)
    return payload as BedSpaceState
  }

  async function handleSave() {
    setError(null)
    const f = Number(free), t = Number(total)
    if (free.trim() === '' || total.trim() === '' || !Number.isInteger(f) || !Number.isInteger(t)) {
      setError('Enter both numbers — free beds, and beds in total'); return
    }
    if (t < 1)  { setError('Total beds must be at least 1'); return }
    if (f > t)  { setError('Free beds cannot be more than total beds'); return }
    setSaving(true)
    const saved = await patch({ bedsFree: f, bedsTotal: t })
    setSaving(false)
    if (saved) onSaved?.()
  }

  async function handleInterval(minutes: number) {
    setError(null)
    const previous = reminder
    setReminder(minutes)
    const saved = await patch({ reminderMinutes: minutes })
    if (!saved) setReminder(previous)
  }

  const meta = STATUS_META[status] ?? STATUS_META.unknown
  const numberField = 'w-24 rounded-xl border border-[var(--border-med)] bg-[var(--row-alt)] px-3 py-2 text-center text-lg font-bold tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]'

  const inner = (
    <>
      {!compact && (
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <BedDouble size={16} className="text-[var(--text-muted)]" />
            <span className="font-bold text-sm">Emergency Bed Space</span>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${meta.color}`}>
              {free !== '' && total !== '' ? `${free} of ${total} free` : meta.label}
            </span>
          </div>
          <div className={`text-xs flex items-center gap-1 ${due ? 'text-[var(--warning)] font-semibold' : 'text-[var(--text-faint)]'}`}>
            {due && <AlertTriangle size={12} />}
            {elapsed === null ? 'Never updated — please set now' : elapsed < 1 ? 'Updated just now' : `Updated ${elapsed}m ago`}
            {due && elapsed !== null && ' — please refresh'}
          </div>
        </div>
      )}

      <div className="flex items-end gap-3 flex-wrap">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Free now</span>
          <input type="number" min={0} inputMode="numeric" value={free}
            onChange={e => setFree(e.target.value)} className={numberField} aria-label="Free emergency beds right now" />
        </label>
        <span className="pb-2.5 text-sm text-[var(--text-muted)]">of</span>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Beds in total</span>
          <input type="number" min={1} inputMode="numeric" value={total}
            onChange={e => setTotal(e.target.value)} className={numberField} aria-label="Emergency beds in total" />
        </label>
        <button onClick={handleSave} disabled={saving}
          className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>

      {error && <div className="text-xs text-[var(--danger)] mt-2">{error}</div>}

      <div className="mt-4 border-t border-[var(--border)] pt-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
          Remind this desk every
        </div>
        <div className="flex gap-2 flex-wrap">
          {REMINDER_OPTIONS.map(o => (
            <button key={o.minutes} onClick={() => handleInterval(o.minutes)}
              className={`text-xs font-semibold px-3 py-1.5 rounded-full border transition-all ${
                reminder === o.minutes
                  ? 'text-[var(--accent)] border-[var(--accent)] bg-[var(--accent-bg,rgba(13,148,136,0.12))]'
                  : 'text-[var(--text-muted)] border-[var(--border-med)] bg-[var(--row-alt)] hover:bg-[var(--border-med)]'
              }`}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="text-[11px] text-[var(--text-faint)] mt-3">
        Patients and ambulance crews see this number before they travel here. The reminder cannot be
        switched off — choose how often it comes instead.
      </div>
    </>
  )

  if (compact) return <div>{inner}</div>

  return (
    <div className={`rounded-2xl border p-4 mb-6 ${due ? 'border-[var(--warning-border)] bg-[var(--warning-bg)]' : 'border-[var(--border)] bg-[var(--card)]'}`}>
      {inner}
    </div>
  )
}
