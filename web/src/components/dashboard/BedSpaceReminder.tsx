'use client'
import { useState, useEffect } from 'react'
import { BedDouble } from 'lucide-react'
import {
  BedSpaceWidget, bedSpaceDue, minutesAgo, DEFAULT_REMINDER_MINUTES, type BedSpaceState,
} from './BedSpaceWidget'

// The recurring bed-space prompt for the emergency desk.
//
// It has no close button, no backdrop click, and no Escape handler, and it is not
// remembered as "dismissed" anywhere: the only thing that clears it is entering the
// numbers. That is deliberate and was asked for -- a patient in an emergency is shown
// this count before deciding whether to travel here, and a hospital that quietly
// stops answering sends people to a full ward. The desk chooses the interval
// (10 min to 5 h, inside the widget); it does not choose whether to be asked.
//
// Everything below the overlay keeps working: this is one hospital-scoped panel, not
// an app-wide block, so nothing else on the dashboard is held hostage by it. It
// re-appears each time the count ages past the chosen interval.
export function BedSpaceReminder({ hospitalId, free, total, status, updatedAt, reminderMinutes }: {
  hospitalId: string
  free: number | null
  total: number | null
  status?: string
  updatedAt: string | null
  reminderMinutes?: number
}) {
  const [live, setLive] = useState<BedSpaceState>({
    beds_free: free ?? null,
    beds_total: total ?? null,
    bed_space_status: (status as BedSpaceState['bed_space_status']) ?? 'unknown',
    bed_space_updated_at: updatedAt,
    bed_space_reminder_minutes: reminderMinutes ?? DEFAULT_REMINDER_MINUTES,
  })
  const [, forceTick] = useState(0)

  // Checked on a timer rather than once on mount: a desk leaves this page open for a
  // whole shift, so the prompt has to arrive without a reload.
  useEffect(() => {
    const t = setInterval(() => forceTick(n => n + 1), 20000)
    return () => clearInterval(t)
  }, [])

  const due = bedSpaceDue(live.bed_space_updated_at, live.bed_space_reminder_minutes)
  if (!due) return null

  const elapsed = minutesAgo(live.bed_space_updated_at)

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="bed-space-reminder-title"
      style={{
        position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,0.72)',
        backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: 20,
      }}
    >
      <div className="w-full max-w-[460px] rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-5"
        style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.5)' }}>
        <div className="flex items-center gap-2 mb-1">
          <BedDouble size={18} className="text-[var(--danger)]" />
          <h2 id="bed-space-reminder-title" className="text-[15px] font-extrabold text-[var(--text)] m-0">
            How many emergency beds are free?
          </h2>
        </div>
        <p className="text-xs text-[var(--text-muted)] mb-4 mt-0">
          {elapsed === null
            ? 'This has never been reported. Patients and ambulance crews are deciding whether to come here.'
            : `Last answered ${elapsed} minute${elapsed === 1 ? '' : 's'} ago. Enter the current count to continue.`}
        </p>
        <BedSpaceWidget
          compact
          hospitalId={hospitalId}
          initialFree={live.beds_free}
          initialTotal={live.beds_total}
          initialStatus={live.bed_space_status}
          initialUpdatedAt={live.bed_space_updated_at}
          initialReminderMinutes={live.bed_space_reminder_minutes}
          onChange={setLive}
        />
      </div>
    </div>
  )
}
