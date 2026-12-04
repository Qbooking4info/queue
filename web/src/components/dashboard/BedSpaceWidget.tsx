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

export const STALE_MINUTES = 2

export function minutesAgo(iso: string | null): number | null {
  if (!iso) return null
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
}

// Patients decide whether to travel here based on this number, so it needs to stay
// current -- the "please refresh" reminder pulses once it's more than 2 minutes old
// (kept aggressive for now while the feature is new), nudging whoever's at the desk
// without requiring a page reload to notice.
export function BedSpaceWidget({ hospitalId, initialStatus, initialUpdatedAt, onChange }: {
  hospitalId: string
  initialStatus: string
  initialUpdatedAt: string | null
  onChange?: (status: BedSpaceStatus, updatedAt: string) => void
}) {
  const [status,    setStatus]    = useState<BedSpaceStatus>((initialStatus as BedSpaceStatus) ?? 'unknown')
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [saving,    setSaving]    = useState<string | null>(null)
  const [error,     setError]     = useState<string | null>(null)
  const [, forceTick] = useState(0)

  useEffect(() => {
    const t = setInterval(() => forceTick(n => n + 1), 15000)
    return () => clearInterval(t)
  }, [])

  const elapsed = minutesAgo(updatedAt)
  const stale = elapsed === null || elapsed >= STALE_MINUTES

  async function handleSelect(next: typeof OPTIONS[number]) {
    setSaving(next); setError(null)
    const res = await fetch(`/api/hospitals/${hospitalId}/bed-space`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    })
    setSaving(null)
    if (!res.ok) { setError('Could not update — try again'); return }
    const body = await res.json()
    setStatus(body.bed_space_status)
    setUpdatedAt(body.bed_space_updated_at)
    onChange?.(body.bed_space_status, body.bed_space_updated_at)
  }

  const meta = STATUS_META[status] ?? STATUS_META.unknown

  return (
    <div className={`rounded-2xl border p-4 mb-6 ${stale ? 'border-[var(--warning-border)] bg-[var(--warning-bg)]' : 'border-[var(--border)] bg-[var(--card)]'}`}>
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <BedDouble size={16} className="text-[var(--text-muted)]" />
          <span className="font-bold text-sm">Emergency Bed Space</span>
          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${meta.color}`}>{meta.label}</span>
        </div>
        <div className={`text-xs flex items-center gap-1 ${stale ? 'text-[var(--warning)] font-semibold animate-pulse' : 'text-[var(--text-faint)]'}`}>
          {stale && <AlertTriangle size={12} />}
          {elapsed === null ? 'Never updated — please set now' : elapsed < 1 ? 'Updated just now' : `Updated ${elapsed}m ago`}
          {stale && elapsed !== null && ' — please refresh'}
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        {OPTIONS.map(s => (
          <button key={s} disabled={saving === s} onClick={() => handleSelect(s)}
            className={`text-xs font-semibold px-3 py-1.5 rounded-full border transition-all disabled:opacity-50 ${
              status === s ? STATUS_META[s].color : 'text-[var(--text-muted)] border-[var(--border-med)] bg-[var(--row-alt)] hover:bg-[var(--border-med)]'
            }`}>
            {saving === s ? '…' : STATUS_META[s].label}
          </button>
        ))}
      </div>
      {error && <div className="text-xs text-[var(--danger)] mt-2">{error}</div>}
      <div className="text-[11px] text-[var(--text-faint)] mt-3">
        Patients see this before they travel here — please keep it current, especially during busy periods.
      </div>
    </div>
  )
}
