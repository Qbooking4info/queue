import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
// Same convention as the other server-lib tests here: `import 'server-only'`
// throws unless resolved under Next's react-server condition, which Vitest does
// not apply.
vi.mock('server-only', () => ({}))
const { paymentsTestMode, buildTestReference, isSimulatedRef, TEST_REF_PREFIX } =
  await import('./payments-test-mode')

/**
 * Test mode auto-settles a payment with no processor involved, so the property
 * that makes it safe is not "it works" -- it is that it CANNOT be on at the same
 * time as a real payment processor. Adding PAYSTACK_SECRET_KEY is what turns it
 * off, in the same step that makes real charges possible.
 *
 * If this file ever goes red, the deployment it is describing can auto-confirm
 * bookings while taking real card payments. That is the one outcome worth a
 * dedicated test.
 */

const saved = { key: process.env.PAYSTACK_SECRET_KEY, flag: process.env.PAYMENTS_TEST_MODE }

function env(key: string | undefined, flag: string | undefined) {
  if (key === undefined) delete process.env.PAYSTACK_SECRET_KEY
  else process.env.PAYSTACK_SECRET_KEY = key
  if (flag === undefined) delete process.env.PAYMENTS_TEST_MODE
  else process.env.PAYMENTS_TEST_MODE = flag
}

beforeEach(() => env(undefined, undefined))
afterEach(() => env(saved.key, saved.flag))

describe('paymentsTestMode — the gate', () => {
  it('is ON when no processor is configured, with no env var needed', () => {
    // So it works on the build already on a phone and the API as deployed.
    expect(paymentsTestMode()).toBe(true)
  })

  it('is OFF the moment a Paystack key exists', () => {
    env('sk_live_abc', undefined)
    expect(paymentsTestMode()).toBe(false)
  })

  it('CANNOT be re-enabled by the env var once a key exists', () => {
    // The whole safety argument. Checked before the flag for exactly this.
    env('sk_live_abc', 'true')
    expect(paymentsTestMode()).toBe(false)
  })

  it('can be forced off while still keyless, restoring pay-at-desk', () => {
    env(undefined, 'false')
    expect(paymentsTestMode()).toBe(false)
  })

  it('treats an empty key as no key', () => {
    // A blank value in a .env or dashboard field is absence, not a processor.
    env('', undefined)
    expect(paymentsTestMode()).toBe(true)
  })
})

describe('simulated references are findable', () => {
  it('marks every reference with the prefix, so they can be deleted before going live', () => {
    const ref = buildTestReference('0e5c6a7b-1111-2222-3333-444455556666')
    expect(ref.startsWith(`${TEST_REF_PREFIX}-`)).toBe(true)
    expect(isSimulatedRef(ref)).toBe(true)
  })

  it('does not mistake a real Paystack reference for a simulated one', () => {
    expect(isSimulatedRef('QUE-0e5c6a7b-1764000000000')).toBe(false)
    expect(isSimulatedRef(null)).toBe(false)
    expect(isSimulatedRef(undefined)).toBe(false)
  })

  it('never repeats, even for the same appointment in the same millisecond', () => {
    // paystack_ref is unique. A timestamp-only reference collided here and the
    // insert would have failed on the constraint rather than saying anything
    // useful, so the reference carries a random tail.
    const id = '0e5c6a7b-1111-2222-3333-444455556666'
    const refs = new Set(Array.from({ length: 500 }, () => buildTestReference(id)))
    expect(refs.size).toBe(500)
  })
})
