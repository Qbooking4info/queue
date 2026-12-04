import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { paystackConfigured, verifyTransaction } from '@/lib/paystack'
import { notifyPatient } from '@/lib/notify-patient'
import { executeRefund } from '@/lib/refunds'

/**
 * GET|POST /api/payments/reconcile — settle checkouts the webhook never closed.
 *
 * A payment is created 'pending' at initialisation and moved to 'success' by
 * the Paystack webhook, or by /api/payments/verify if the patient returns to
 * the app first. When neither happens — the patient abandoned the page, or the
 * webhook was lost — the row stays 'pending' for ever. In production five did,
 * the oldest for seven weeks, and three of them belonged to appointments that
 * had since been completed: the patient was seen, and the books still said the
 * payment was in flight.
 *
 * Why this asks Paystack rather than running on a timer: an abandoned checkout
 * and a successful one whose webhook was dropped look identical from inside the
 * database. Ageing rows out to 'failed' would write off real money silently and
 * nobody would find out. Only Paystack knows which it was, so this asks about
 * each one and records the answer.
 *
 * Driven by the `reconcile-payments` pg_cron job through
 * `invoke_payment_reconcile()`, every 20 minutes, with the shared cron secret.
 * Safe to call at any frequency and concurrently: every write is guarded on
 * `status = 'pending'`, so whichever caller arrives second is a no-op.
 */

// Old enough that the webhook has plainly not arrived, young enough that a
// patient still on the Paystack page is left alone.
const MIN_AGE_MINUTES = 30
// One cron tick must finish well inside the function timeout; the rest are
// picked up on the next pass.
const BATCH = 25

function authorize(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false   // fail closed
  const header = req.headers.get('authorization')
  if (!header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(req: NextRequest) { return handle(req) }
export async function POST(req: NextRequest) { return handle(req) }

async function handle(req: NextRequest) {
  if (!authorize(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = createAdminClient()

  // Releasing unpaid holds does not involve the processor at all -- it is the
  // absence of a payment that decides it -- so it must still run when Paystack
  // is unconfigured. Otherwise a deployment without keys would accumulate
  // bookings nobody could pay for and nothing would ever clear them.
  if (!paystackConfigured()) {
    return NextResponse.json({
      skipped: 'payments not configured',
      released: await releaseUnpaidHolds(db),
    })
  }
  const cutoff = new Date(Date.now() - MIN_AGE_MINUTES * 60_000).toISOString()

  const { data: stale, error } = await db
    .from('payments')
    .select('id, appointment_id, amount, patient_id, paystack_ref')
    .eq('status', 'pending')
    .not('paystack_ref', 'is', null)
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(BATCH)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let settled = 0, failed = 0, stillOpen = 0, errored = 0

  for (const p of (stale ?? []) as {
    id: string; appointment_id: string | null; amount: number
    patient_id: string | null; paystack_ref: string
  }[]) {
    try {
      const v = await verifyTransaction(p.paystack_ref)

      if (v.status === 'success') {
        const expectedKobo = Math.round(Number(p.amount) * 100)
        if (v.amount !== expectedKobo) {
          // Same treatment as the verify route: a mismatch is never silently
          // accepted as payment.
          console.error('[payments] AMOUNT MISMATCH on reconcile', p.paystack_ref, { expectedKobo, got: v.amount })
          await db.from('payments').update({
            status: 'failed',
            failure_reason: `amount mismatch: expected ${expectedKobo} kobo, got ${v.amount}`,
          } as never).eq('id', p.id).eq('status', 'pending')
          failed++
          continue
        }

        const { data: updated } = await db.from('payments').update({
          status: 'success',
          paid_at: v.paid_at ?? new Date().toISOString(),
          verified_at: new Date().toISOString(),
          method: v.channel,
          webhook_event: 'reconcile.cron',
        } as never).eq('id', p.id).eq('status', 'pending').select('id')

        if (!updated?.length) continue   // the webhook got there first

        settled++
        if (p.appointment_id) {
          await db.from('appointments')
            .update({ status: 'confirmed', updated_at: new Date().toISOString() } as never)
            .eq('id', p.appointment_id).in('status', ['pending'])
          await notifyPatient(
            db, p.appointment_id, 'confirmed', 'Payment received',
            'Your payment has been received and your booking is confirmed.',
          )
        }
        continue
      }

      // Paystack's own verdict. 'abandoned' and 'failed' are terminal there, so
      // recording them here is reporting what happened rather than guessing.
      if (v.status === 'abandoned' || v.status === 'failed' || v.status === 'reversed') {
        await db.from('payments').update({
          status: 'failed',
          failure_reason: `paystack: ${v.status}`,
        } as never).eq('id', p.id).eq('status', 'pending')
        failed++
        continue
      }

      // Anything else ('ongoing', 'queued', 'processing') is still live at
      // Paystack: leave it alone and look again next tick.
      stillOpen++
    } catch (err) {
      // One unreachable reference must not stop the batch.
      console.error('[payments] reconcile failed', p.paystack_ref, err)
      errored++
    }
  }

  const released = await releaseUnpaidHolds(db)
  const refunded = await refundExpiredApprovals(db)

  return NextResponse.json({
    checked: stale?.length ?? 0, settled, failed, stillOpen, errored,
    released, refunded,
  })
}

/**
 * Cancel bookings that were never paid for.
 *
 * Payment comes before the booking now, and the booking row is what holds the
 * slot while the patient is on the checkout page -- so an abandoned checkout
 * leaves a real row that nobody paid for. Without this sweep that row keeps the
 * slot, shows up in the hospital's lists, and is indistinguishable from a
 * booking someone is coming to.
 *
 * It is a sweep rather than a timer inside the request because the patient can
 * walk away at any point: close the app on the Paystack page, lose signal, pay
 * on the third attempt forty minutes later. Only the absence of a successful
 * payment after the hold has expired settles it.
 *
 * Deliberately narrow, because cancelling a real booking by mistake is far
 * worse than leaving a dead one lying around:
 *
 *   · status 'pending' only -- a confirmed booking has been paid for (that is
 *     what confirms it), and a checked-in one has the patient in the building.
 *   · never an emergency. An emergency booking is confirmed on creation with no
 *     payment gate at all: nobody is turned away from an emergency over money,
 *     so nothing here may cancel one.
 *   · never an HMO booking. Those are settled against the patient's insurer at
 *     the desk, so "no payment row" is their normal state, not an abandonment.
 *   · nothing with any payment row that is still pending -- that patient may be
 *     on the Paystack page right now, and the loop above is already watching it.
 */
const HOLD_MINUTES = 45

async function releaseUnpaidHolds(db: ReturnType<typeof createAdminClient>): Promise<number> {
  const cutoff = new Date(Date.now() - HOLD_MINUTES * 60_000).toISOString()

  const { data: holds } = await db
    .from('appointments')
    .select('id, booking_ref, payment_method, urgency, created_at')
    .eq('status', 'pending')
    .neq('urgency', 'emergency')
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(100)

  let released = 0
  for (const h of (holds ?? []) as unknown as {
    id: string; booking_ref: string | null; payment_method: string | null
  }[]) {
    if (h.payment_method === 'hmo') continue

    const { data: pays } = await db
      .from('payments')
      .select('id, status')
      .eq('appointment_id', h.id)
      .in('status', ['success', 'pending'])
      .limit(1)
    if (pays?.length) continue   // paid, or still paying

    const now = new Date().toISOString()
    const { data: cancelled } = await db
      .from('appointments')
      .update({
        status: 'cancelled',
        cancellation_reason: 'Not paid -- the booking was released',
        cancelled_at: now,
        refund_pct: 0,
        updated_at: now,
      } as never)
      .eq('id', h.id)
      .eq('status', 'pending')
      .select('id')
    if (!cancelled?.length) continue

    released++
    await notifyPatient(
      db, h.id, 'cancelled', 'Booking released',
      `Your booking ${h.booking_ref ?? ''} was not paid for, so the time has been released. `
        + 'Nothing was charged. You can book again whenever you are ready.',
    )
  }
  return released
}

/**
 * Refund bookings that died waiting for a decision.
 *
 * expire_stale_approvals() runs in Postgres and marks these 'expired'; it
 * cannot reverse a card, and it has no business trying. This is the other half:
 * an expired booking is case 1 of the refund policy -- the patient paid, waited
 * and never got an answer -- so the money goes back.
 *
 * executeRefund is guarded on the payment row's own status, so a booking swept
 * here twice refunds once.
 */
async function refundExpiredApprovals(db: ReturnType<typeof createAdminClient>): Promise<number> {
  const { data: expired } = await db
    .from('appointments')
    .select('id')
    .eq('approval_status', 'expired')
    .eq('refund_pct', 100)
    .limit(50)

  let refunded = 0
  for (const e of (expired ?? []) as unknown as { id: string }[]) {
    const { data: paid } = await db
      .from('payments')
      .select('id')
      .eq('appointment_id', e.id)
      .eq('status', 'success')
      .limit(1)
    if (!paid?.length) continue

    const out = await executeRefund(db, e.id, { trigger: 'not_approved' })
    if (out.status === 'reversing' || out.status === 'credited') refunded++
    else if (out.status === 'failed') {
      console.error('[payments] expired-approval refund failed', e.id, out.error)
    }
  }
  return refunded
}
