import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyPatient } from '@/lib/notify-patient'
import { paystackConfigured, refundTransaction } from '@/lib/paystack'

type Db = ReturnType<typeof createAdminClient>

export {
  REFUND_WINDOW_HOURS, hoursUntil, decideRefund,
  type RefundTrigger, type RefundDecision,
} from '@/lib/refund-policy'
import { decideRefund, type RefundTrigger } from '@/lib/refund-policy'

export type RefundOutcome =
  /** Reversed to the card or account that paid. Days to land, not minutes. */
  | { status: 'reversing'; amountKobo: number; via: 'paystack' }
  /** A wallet-funded booking has no card to reverse to; credited back instead. */
  | { status: 'credited'; amountKobo: number; via: 'wallet' }
  /** Policy says no refund. */
  | { status: 'not_due'; reason: string }
  /** Nothing was ever paid, so there is nothing to send back. */
  | { status: 'nothing_paid' }
  /** An earlier call already refunded it. */
  | { status: 'already_refunded' }
  /** The money is owed but could not be sent. Needs a human. */
  | { status: 'failed'; error: string }

/**
 * Apply the policy to one appointment and, if a refund is due, send it back.
 *
 * Idempotent: the payment row is claimed with a guarded update (success ->
 * refunded) BEFORE the processor is called, so two concurrent cancellations
 * cannot both reach Paystack. If the processor then fails, the row is put back
 * to success and the caller is told -- the money is still owed, and the next
 * attempt will find it rather than skipping a row that looks done.
 *
 * refund_pct on the appointment is written either way: it is the record of what
 * the policy decided, and both the front desk and the patient read it.
 */
export async function executeRefund(
  db: Db,
  appointmentId: string,
  args: { trigger: RefundTrigger; notify?: boolean },
): Promise<RefundOutcome> {
  const { data: appt } = await db
    .from('appointments')
    .select('id, appointment_date, start_time, booking_ref')
    .eq('id', appointmentId)
    .single()
  if (!appt) return { status: 'nothing_paid' }

  const a = appt as unknown as {
    appointment_date: string; start_time: string | null; booking_ref: string | null
  }
  const decision = decideRefund({
    trigger: args.trigger,
    appointmentDate: a.appointment_date,
    startTime: a.start_time,
  })

  await db.from('appointments')
    .update({ refund_pct: decision.pct, updated_at: new Date().toISOString() } as never)
    .eq('id', appointmentId)

  if (decision.pct === 0) return { status: 'not_due', reason: decision.reason }

  // The successful payment for this booking, oldest first: if a duplicate
  // charge were ever recorded, the original is the one reversed. The webhook
  // already credits a genuine duplicate to the wallet, so there should only
  // ever be one.
  const { data: rows } = await db
    .from('payments')
    .select('id, amount, method, paystack_ref, patient_id, status')
    .eq('appointment_id', appointmentId)
    .eq('status', 'success')
    .order('created_at', { ascending: true })
    .limit(1)

  const payment = (rows ?? [])[0] as unknown as {
    id: string; amount: number | string; method: string | null
    paystack_ref: string | null; patient_id: string | null
  } | undefined

  if (!payment) {
    const { data: already } = await db
      .from('payments')
      .select('id')
      .eq('appointment_id', appointmentId)
      .eq('status', 'refunded')
      .limit(1)
    return already?.length ? { status: 'already_refunded' } : { status: 'nothing_paid' }
  }

  // payments.amount is in NAIRA, despite the column comment saying kobo -- see
  // api/wallet/pay, which writes fee.total, and api/payments/reconcile, which
  // multiplies by 100 to compare against Paystack. Getting this wrong by a
  // factor of 100 is the most expensive mistake available in this file.
  const amountKobo = Math.round(Number(payment.amount) * 100)
  const now = new Date().toISOString()

  // Claim it first. A second caller finds no success row and returns
  // already_refunded instead of sending the money twice.
  const { data: claimed } = await db
    .from('payments')
    .update({ status: 'refunded', refund_reason: decision.reason, refunded_at: now } as never)
    .eq('id', payment.id)
    .eq('status', 'success')
    .select('id')
  if (!claimed?.length) return { status: 'already_refunded' }

  const unclaim = async (err: string): Promise<RefundOutcome> => {
    await db.from('payments')
      .update({ status: 'success', refund_reason: null, refunded_at: null } as never)
      .eq('id', payment.id)
    return { status: 'failed', error: err }
  }

  // A wallet-funded booking has no card behind it. Crediting the wallet is the
  // only reversal that exists for it, and it is instant.
  if (payment.method === 'wallet' || !payment.paystack_ref) {
    if (!payment.patient_id) return unclaim('No payer on the payment record')
    const { error } = await (db as unknown as {
      rpc: (fn: string, a: Record<string, unknown>) => Promise<{ error: { message: string } | null }>
    }).rpc('wallet_apply', {
      p_user: payment.patient_id,
      p_amount_kobo: amountKobo,
      p_type: 'refund',
      p_appointment: appointmentId,
      p_description: `Refund for ${a.booking_ref ?? 'booking'}: ${decision.reason}`,
    })
    if (error) return unclaim(error.message)

    if (args.notify !== false) {
      await notifyPatient(
        db, appointmentId, 'payment_refunded', 'Refunded to your Queue wallet',
        `${decision.reason}. The full amount is back in your Queue wallet and can be used now.`,
      )
    }
    return { status: 'credited', amountKobo, via: 'wallet' }
  }

  if (!paystackConfigured()) {
    return unclaim('Payments are not configured, so the card cannot be reversed')
  }

  try {
    await refundTransaction({
      reference: payment.paystack_ref,
      amountKobo,
      reason: `${decision.reason} (${a.booking_ref ?? appointmentId})`,
    })
  } catch (e) {
    return unclaim(e instanceof Error ? e.message : String(e))
  }

  if (args.notify !== false) {
    await notifyPatient(
      db, appointmentId, 'payment_refunded', 'Refund on its way',
      `${decision.reason}. The full amount is being reversed to the card or account you paid with. `
        + 'Bank refunds usually take 5 to 10 working days to appear on your statement.',
    )
  }
  return { status: 'reversing', amountKobo, via: 'paystack' }
}
