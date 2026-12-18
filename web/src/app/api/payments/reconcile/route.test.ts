import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

const verifyTransaction = vi.fn()
vi.mock('@/lib/paystack', () => ({
  paystackConfigured: () => true,
  verifyTransaction: (ref: string) => verifyTransaction(ref),
}))
const notifyPatient = vi.fn(() => Promise.resolve())
vi.mock('@/lib/notify-patient', () => ({ notifyPatient: (...a: unknown[]) => notifyPatient(...(a as [])) }))

const stale = {
  current: [{ id: 'pay-1', appointment_id: 'appt-1', amount: 5000, patient_id: 'U1', paystack_ref: 'ref-1' }],
}

function mockDb() {
  const updates: { table: string; row: Record<string, unknown> }[] = []
  return {
    updates,
    from: vi.fn((table: string) => {
      const b: Record<string, unknown> = {}
      // Only the payments listing resolves to rows; the guarded updates return one.
      //
      // `appointments` resolves EMPTY on purpose. These tests are about the
      // settling loop, and the same handler also runs releaseUnpaidHolds, which
      // queries appointments for 45-minute-old pending holds. Handing that query
      // the payment rows above invented holds that do not exist, and the refunds
      // they triggered showed up as payment writes the settling assertions never
      // expected. A hospital with no stale holds is the scenario under test.
      b.then = (ok: (v: unknown) => unknown) => Promise.resolve(
        table === 'appointments' && !updates.length
          ? { data: [], error: null }
          : table === 'payments' && !updates.length
            ? { data: stale.current, error: null }
            : { data: [{ id: 'pay-1' }], error: null },
      ).then(ok)

      // Every PostgREST filter resolves to the same chainable builder, created on
      // demand. Listing them by hand is what broke this file: the route grew a
      // .neq('urgency', 'emergency') in releaseUnpaidHolds and a .single() in
      // executeRefund, and each threw "not a function" and took all five settling
      // tests down while the production code was perfectly correct. Terminators
      // (single, maybeSingle) work because the builder is itself thenable.
      const proxy: Record<string, unknown> = new Proxy(b, {
        get(target, prop, recv) {
          if (typeof prop !== 'string' || prop in target) return Reflect.get(target, prop, recv)
          const fn = prop === 'update'
            ? vi.fn((row: Record<string, unknown>) => { updates.push({ table, row }); return proxy })
            : vi.fn(() => proxy)
          target[prop] = fn
          return fn
        },
      })
      return proxy
    }),
  }
}
const dbMock = { current: mockDb() }
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => dbMock.current }))

const { POST } = await import('./route')
const call = (auth?: string) => POST(new NextRequest('http://localhost/api/payments/reconcile', {
  method: 'POST', headers: auth ? { authorization: auth } : {},
}))

const payUpdates = () => dbMock.current.updates.filter(u => u.table === 'payments')

beforeEach(() => {
  dbMock.current = mockDb()
  verifyTransaction.mockReset()
  notifyPatient.mockClear()
  process.env.CRON_SECRET = 's3cret'
  stale.current = [{ id: 'pay-1', appointment_id: 'appt-1', amount: 5000, patient_id: 'U1', paystack_ref: 'ref-1' }]
})

describe('POST /api/payments/reconcile — authorisation', () => {
  it('refuses without the cron secret', async () => {
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
  })

  it('fails closed when no secret is configured', async () => {
    delete process.env.CRON_SECRET
    expect((await call('Bearer anything')).status).toBe(401)
  })
})

describe('POST /api/payments/reconcile — settling', () => {
  it('marks a genuinely paid checkout success and confirms the booking', async () => {
    verifyTransaction.mockResolvedValue({ status: 'success', amount: 500000, channel: 'card', paid_at: '2026-10-28T09:00:00Z' })
    const res = await call('Bearer s3cret')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ settled: 1 })

    const row = payUpdates()[0].row
    expect(row.status).toBe('success')
    expect(row.webhook_event).toBe('reconcile.cron')
    expect(notifyPatient).toHaveBeenCalled()
  })

  it('writes off an abandoned checkout with Paystack as the reason', async () => {
    verifyTransaction.mockResolvedValue({ status: 'abandoned', amount: 0 })
    const res = await call('Bearer s3cret')
    expect(await res.json()).toMatchObject({ failed: 1 })
    expect(payUpdates()[0].row).toMatchObject({ status: 'failed', failure_reason: 'paystack: abandoned' })
  })

  it('leaves a still-processing payment alone', async () => {
    verifyTransaction.mockResolvedValue({ status: 'ongoing', amount: 0 })
    const res = await call('Bearer s3cret')
    expect(await res.json()).toMatchObject({ stillOpen: 1, settled: 0, failed: 0 })
    expect(payUpdates()).toEqual([])
  })

  it('never accepts a success whose amount disagrees with the booking', async () => {
    // Paying ₦100 for a ₦5,000 consultation must not confirm it.
    verifyTransaction.mockResolvedValue({ status: 'success', amount: 10000, channel: 'card' })
    const res = await call('Bearer s3cret')
    expect(await res.json()).toMatchObject({ failed: 1, settled: 0 })
    expect(String(payUpdates()[0].row.failure_reason)).toContain('amount mismatch')
    expect(notifyPatient).not.toHaveBeenCalled()
  })

  it('one unreachable reference does not stop the batch', async () => {
    verifyTransaction.mockRejectedValue(new Error('paystack down'))
    const res = await call('Bearer s3cret')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ errored: 1 })
  })
})
