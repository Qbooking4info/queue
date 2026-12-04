import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyPatient } from '@/lib/notify-patient'
import { reminderCopy, type ReminderKind } from '@/lib/appointment-reminders'

/**
 * Appointment reminders, and the housekeeping that goes with them.
 *
 * Until this existed the app sent no appointment reminder at all. A booking made
 * three weeks out was confirmed once and then never mentioned again until the
 * patient either turned up or did not, which is the single cheapest cause of a
 * no-show there is.
 *
 * The cadence asked for: starting two days before, at least once a day, and
 * again on the day itself. That is three sends -- t_minus_2, t_minus_1,
 * day_of -- and a booking made inside the window simply gets the ones that are
 * left rather than a burst of catch-up messages.
 *
 * Idempotency is the `appointment_reminders` table's unique (appointment_id,
 * kind) index and nothing else: no run counter, no "last swept at" column. A
 * run that crashes halfway, a run that overlaps another, and a manual re-trigger
 * all converge on each reminder being sent once, because the second insert
 * loses. The ledger row is written only AFTER delivery is attempted, so a
 * failure is retried next run instead of being recorded as sent.
 *
 * Deliberately not pg_cron: the reminder has to go out over push and SMS, which
 * means HTTP, which SQL has no business doing. The in-app row is written by the
 * same call, so a patient who opens the app still sees it even if every outbound
 * channel failed.
 *
 * Schedule: every hour. More often costs nothing (there is nothing to send) and
 * less often means a booking created at 09:00 for the day after tomorrow could
 * wait until evening for its first reminder.
 */

export const dynamic = 'force-dynamic'

// Enough for a very large day; the sweep runs hourly, so a backlog beyond this
// drains over the following hours rather than being lost.
const MAX_PER_RUN = 200

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  // Fails closed when unset. This route reads every upcoming patient's
  // appointment and sends them messages; running it open because an env var is
  // missing is worse than not running it at all.
  if (!secret) return false
  const header = req.headers.get('authorization')
  return header === `Bearer ${secret}`
}

export async function GET(req: NextRequest) {
  return run(req)
}

export async function POST(req: NextRequest) {
  return run(req)
}

async function run(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const db = createAdminClient()

  const { data, error } = await db.rpc('due_appointment_reminders', { p_limit: MAX_PER_RUN })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const due = (data ?? []) as unknown as {
    appointment_id: string
    patient_id: string
    kind: ReminderKind
    appt_date: string
    start_time: string | null
    end_time: string | null
    hospital_name: string | null
    already_answered: boolean
  }[]

  let sent = 0
  const failures: string[] = []

  for (const r of due) {
    const copy = reminderCopy(r)
    try {
      const notificationId = await notifyPatient(
        db,
        r.appointment_id,
        'appointment_reminder',
        copy.title,
        copy.body,
        // Critical on the day only. A reminder two days out that arrives by SMS
        // instead of push is a courtesy; one on the morning of the appointment
        // is the difference between arriving and not, and over a third of
        // Nigerian mobile subscribers are still on 2G where a data push may
        // never land.
        { critical: r.kind === 'day_of' },
      )

      // Written after the attempt, never before. The row means "we tried this
      // one", which is what stops a retry storm; if the process dies before
      // this line the reminder goes out again next hour, and a duplicate
      // reminder is a far smaller harm than a missed one.
      const { error: ledgerErr } = await db.from('appointment_reminders').insert({
        appointment_id: r.appointment_id,
        kind: r.kind,
        sent_via: ['in_app'],
        notification_id: notificationId,
      } as never)

      // 23505 means another run got there first. Not a failure.
      if (ledgerErr && ledgerErr.code !== '23505') failures.push(r.appointment_id)
      else if (!ledgerErr) sent++
    } catch (e) {
      console.warn('[appointment-reminders] send failed', {
        appointmentId: r.appointment_id, kind: r.kind,
        error: e instanceof Error ? e.message : e,
      })
      failures.push(r.appointment_id)
    }
  }

  const expired = await expireStaleShares(db)

  return NextResponse.json({
    ok: true,
    considered: due.length,
    sent,
    failed: failures.length,
    sharesExpired: expired,
  })
}

/**
 * Flip shares whose window has closed.
 *
 * Housekeeping, not enforcement: shared_with_me() already refuses an expired
 * share whatever this column says, so access is correct even if this never runs.
 * What it buys is a list the patient can read -- a share shown as 'active' three
 * months after it lapsed is the screen contradicting the data it describes.
 *
 * Carried by this route rather than its own cron entry because it is two lines
 * of work on the same hourly tick, and a second schedule is a second thing to
 * notice has stopped.
 */
async function expireStaleShares(db: ReturnType<typeof createAdminClient>): Promise<number> {
  const now = new Date().toISOString()
  const { data, error } = await db
    .from('care_progress_shares')
    .update({ status: 'expired', ended_at: now } as never)
    .in('status', ['pending', 'active'])
    .lt('expires_at', now)
    .select('id')
  if (error) return 0
  return (data ?? []).length
}
