import 'server-only'
import { randomBytes } from 'crypto'
import { paystackConfigured } from './paystack'

/**
 * Test mode: a "Pay now" that settles immediately, with no processor involved.
 *
 * Asked for while the apps are being tested, before a provider is chosen. The
 * problem it solves is not that Paystack is slow — it is that online payment is
 * currently unreachable end to end. `/api/payments/initialize` fails closed
 * twice over: once because no PAYSTACK_SECRET_KEY is configured, and again
 * because no hospital has a `paystack_subaccount_code`. So every booking fell
 * back to pay-at-desk and no payment, receipt, wallet refund or paid-booking
 * screen could be exercised at all.
 *
 * ## Why this gate, and not an env var alone
 *
 * The condition is "no payment processor is configured", not a flag someone
 * remembers to unset. Two consequences, both deliberate:
 *
 *  - It needs no configuration to switch on, so it works on the build already
 *    on a phone and on the deployed API as they stand.
 *  - It CANNOT be active once PAYSTACK_SECRET_KEY exists. Adding the real key
 *    is what turns it off, in the same step that makes real charges possible.
 *    There is no window where a live processor and auto-settlement coexist.
 *
 * That ordering is the whole safety argument. With no secret key, no charge can
 * be created and no money can move, so auto-settling is a stub standing in for
 * a processor that is not there — not a way to bypass one that is.
 *
 * `PAYMENTS_TEST_MODE=false` forces the old pay-at-desk behaviour back for
 * anyone who wants the 503 while still keyless.
 *
 * ## Every simulated payment says so
 *
 * These rows land in the one production database, so they are made findable
 * rather than indistinguishable from real ones:
 *
 *  - `paystack_ref` starts with `TESTPAY-`
 *  - `metadata.simulated` is `true`, with `metadata.simulated_reason`
 *  - `webhook_event` is `test-mode.auto-settled`
 *  - `method` stays NULL — no instrument was used, and the CHECK on that column
 *    has no value for "none", so inventing one would mean a migration to record
 *    a fiction. Receipts read `metadata.simulated` instead.
 *
 * To clear them before going live:
 *   delete from payments where paystack_ref like 'TESTPAY-%';
 */
export function paymentsTestMode(): boolean {
  // A configured processor always wins. Checked first so the env var cannot
  // re-enable auto-settlement once real charges are possible.
  if (paystackConfigured()) return false
  return process.env.PAYMENTS_TEST_MODE !== 'false'
}

/** Prefix on every simulated payment's reference, so they can be found and deleted. */
export const TEST_REF_PREFIX = 'TESTPAY'

/**
 * A unique reference for one simulated payment.
 *
 * The random tail is not decoration: `payments.paystack_ref` is unique, and a
 * timestamp alone collides for two calls landing in the same millisecond, which
 * would fail the insert with a constraint violation rather than anything
 * legible. Same reasoning as buildReference() in lib/paystack.ts.
 */
export function buildTestReference(appointmentId: string): string {
  return [
    TEST_REF_PREFIX,
    appointmentId.slice(0, 8),
    Date.now(),
    randomBytes(4).toString('hex'),
  ].join('-')
}

/** True for a payment row this mode created. */
export function isSimulatedRef(ref: string | null | undefined): boolean {
  return !!ref && ref.startsWith(`${TEST_REF_PREFIX}-`)
}
