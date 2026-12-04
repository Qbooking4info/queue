import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyPatient } from '@/lib/notify-patient'

type Db = ReturnType<typeof createAdminClient>

/**
 * What happens to a booking once its payment is recorded as successful.
 *
 * Three paths now settle a payment -- the Paystack webhook, the manual verify
 * endpoint, and test mode -- and the booking must end up in the same state
 * whichever one got there first. Keeping it in one function is what makes that
 * true; three copies drift, and the one that drifts silently is the one that
 * stops telling the patient anything.
 *
 * Two properties worth stating:
 *
 *  - The status write is guarded to `pending`. A booking that is already
 *    `checked_in` or `in_progress` must NOT be dragged back to `confirmed`: the
 *    patient is in the building, possibly in front of the doctor, and paying at
 *    that point is normal. The guard makes this a no-op rather than a regression
 *    of their queue state.
 *
 *  - `approval_status` is deliberately untouched. Payment is not approval. A
 *    booking into a clinic that reviews its intake stays `pending_approval`
 *    after paying, and the hospital still decides; confirming it here would let
 *    a patient buy their way past a clinical gate.
 */
export async function settlePaidAppointment(
  db: Db,
  appointmentId: string,
  opts: { title?: string; body?: string } = {},
): Promise<void> {
  await db.from('appointments')
    .update({ status: 'confirmed', updated_at: new Date().toISOString() } as never)
    .eq('id', appointmentId)
    .in('status', ['pending'])

  await notifyPatient(
    db, appointmentId, 'confirmed',
    opts.title ?? 'Payment received',
    opts.body ?? 'Your payment has been received and your booking is confirmed.',
  )
}
