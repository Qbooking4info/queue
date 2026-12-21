'use client'
import { useState, useEffect } from 'react'
import { useTheme } from '@/contexts/ThemeContext'
import { BedDouble, AlertTriangle } from 'lucide-react'
import {
  BedSpaceWidget, STATUS_META, minutesAgo, bedSpaceDue, describeBeds,
  DEFAULT_REMINDER_MINUTES, type BedSpaceStatus, type BedSpaceState,
} from './BedSpaceWidget'

// Clickable summary tile for the Overview page -- opens a modal with the full
// BedSpaceWidget rather than embedding all four buttons inline, so it reads as
// one quick-action among the rest of the page instead of dominating it.
export function BedSpaceCard({ hospitalId, status, updatedAt, free, total, reminderMinutes }: {
  hospitalId: string
  status: BedSpaceStatus
  updatedAt: string | null
  free?: number | null
  total?: number | null
  reminderMinutes?: number
}) {
  const { theme: C } = useTheme()
  const [open, setOpen] = useState(false)
  const [live, setLive] = useState<BedSpaceState>({
    beds_free: free ?? null,
    beds_total: total ?? null,
    bed_space_status: status,
    bed_space_updated_at: updatedAt,
    bed_space_reminder_minutes: reminderMinutes ?? DEFAULT_REMINDER_MINUTES,
  })
  const [, forceTick] = useState(0)

  useEffect(() => {
    setLive({
      beds_free: free ?? null,
      beds_total: total ?? null,
      bed_space_status: status,
      bed_space_updated_at: updatedAt,
      bed_space_reminder_minutes: reminderMinutes ?? DEFAULT_REMINDER_MINUTES,
    })
  }, [status, updatedAt, free, total, reminderMinutes])

  useEffect(() => {
    const t = setInterval(() => forceTick(n => n + 1), 15000)
    return () => clearInterval(t)
  }, [])

  const liveUpdatedAt = live.bed_space_updated_at
  const elapsed = minutesAgo(liveUpdatedAt)
  // "Stale" is now the hospital's own chosen reminder interval, not a fixed 2 minutes.
  const stale = bedSpaceDue(liveUpdatedAt, live.bed_space_reminder_minutes)
  const counts = describeBeds(live.beds_free, live.beds_total)
  const meta = STATUS_META[live.bed_space_status] ?? STATUS_META.unknown

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, width: '100%',
          textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
          background: stale ? C.redLight : C.card,
          border: `1px solid ${stale ? C.red + '55' : C.border}`,
          borderRadius: 16, padding: '14px 18px', marginBottom: 20,
          transition: 'box-shadow 0.2s, transform 0.15s',
        }}
        onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-1px)')}
        onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
      >
        <div style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0,
          background: (stale ? C.red : C.accent) + '22',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: stale ? C.red : C.accent }}>
          <BedDouble size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: C.text }}>Emergency Bed Space</span>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 99,
              background: stale ? C.red + '22' : C.accentLight,
              color: stale ? C.red : C.accent }}>{counts ?? meta.label}</span>
          </div>
          <div className={stale ? 'bedspace-flash-text' : undefined} style={{ fontSize: 11.5, color: stale ? C.red : C.textMuted, marginTop: 2,
            display: 'flex', alignItems: 'center', gap: 4, fontWeight: stale ? 600 : 400,
            animation: stale ? 'bedspace-flash 2s ease-in-out infinite' : 'none' }}>
            {stale && <AlertTriangle size={11} />}
            {elapsed === null ? 'Never updated — tap to set now' : elapsed < 1 ? 'Updated just now' : `Updated ${elapsed}m ago — tap to update`}
          </div>
        </div>
        <span style={{ color: C.textMuted, fontSize: 16 }}>›</span>
      </button>
      <style>{`
        @keyframes bedspace-flash { 0%, 100% { opacity: 1 } 50% { opacity: 0.45 } }
        /* Runs indefinitely while the bed-space count is stale -- could be minutes or
           hours on a hospital ops dashboard someone stares at all shift, with no way to
           pause it (WCAG 2.2.2). Color, the warning icon, and the "tap to update" text
           already carry the stale state, so turning off just the flash loses no
           information for anyone who has asked the OS/browser to reduce motion. */
        @media (prefers-reduced-motion: reduce) {
          .bedspace-flash-text { animation: none !important; }
        }
      `}</style>

      {open && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={e => e.target === e.currentTarget && setOpen(false)}
        >
          <div style={{ width: '100%', maxWidth: 460, background: C.card, border: `1px solid ${C.border}`,
            borderRadius: 20, boxShadow: '0 24px 64px rgba(0,0,0,0.5)', padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Update Bed Space</div>
              <button onClick={() => setOpen(false)} aria-label="Close" style={{ background: 'none', border: 'none',
                color: C.textMuted, fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>×</button>
            </div>
            <BedSpaceWidget
              compact
              hospitalId={hospitalId}
              initialFree={live.beds_free}
              initialTotal={live.beds_total}
              initialStatus={live.bed_space_status}
              initialUpdatedAt={liveUpdatedAt}
              initialReminderMinutes={live.bed_space_reminder_minutes}
              onChange={setLive}
            />
          </div>
        </div>
      )}
    </>
  )
}
