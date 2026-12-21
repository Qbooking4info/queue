import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('server-only', () => ({}))

const requireRole = vi.fn()
vi.mock('@/lib/supabase/auth-server', () => ({
  requireRole: (...a: unknown[]) => requireRole(...(a as [])),
}))

/** Captures what the route actually writes to `hospitals`. */
const written: Record<string, unknown>[] = []
const row = {
  beds_free: 3, beds_total: 12, bed_space_status: 'limited',
  // Deliberately stale: this is what the DB returns when the trigger declines
  // to move the timestamp because the counts did not change.
  bed_space_updated_at: '2026-12-20T00:00:00.000Z',
  bed_space_reminder_minutes: 15,
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const b: Record<string, unknown> = {}
      const proxy: unknown = new Proxy(b, {
        get(_t, prop: string) {
          if (prop === 'then') return undefined
          if (prop === 'update') return (u: Record<string, unknown>) => { written.push(u); return proxy }
          if (prop === 'single' || prop === 'maybeSingle') return () => Promise.resolve({ data: row, error: null })
          return () => proxy
        },
      })
      return proxy
    },
  }),
}))

const { PATCH } = await import('./route')

function req(body: unknown) {
  return new NextRequest('http://localhost:3000/api/hospitals/H1/bed-space', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
}
const ctx = { params: Promise.resolve({ id: 'H1' }) }

beforeEach(() => {
  written.length = 0
  requireRole.mockResolvedValue({ caller: { role: 'hospital_admin', hospitalId: 'H1', clinicId: null } })
})

describe('PATCH bed-space', () => {
  it('stamps bed_space_updated_at whenever counts are submitted', async () => {
    const before = Date.now()
    const res = await PATCH(req({ bedsFree: 3, bedsTotal: 12 }), ctx)
    expect(res.status).toBe(200)
    expect(written).toHaveLength(1)
    // The whole point: re-confirming an UNCHANGED count must still count as an
    // answer. The DB trigger only moves this when the numbers differ, which
    // left the desk's uncloseable prompt reopening after a successful save.
    const stamped = written[0].bed_space_updated_at as string
    expect(typeof stamped).toBe('string')
    expect(Date.parse(stamped)).toBeGreaterThanOrEqual(before)
  })

  it('does not stamp when only the reminder interval changes', async () => {
    const res = await PATCH(req({ reminderMinutes: 60 }), ctx)
    expect(res.status).toBe(200)
    expect(written[0]).toEqual({ bed_space_reminder_minutes: 60 })
  })

  it('rejects free beds above the total', async () => {
    const res = await PATCH(req({ bedsFree: 20, bedsTotal: 12 }), ctx)
    expect(res.status).toBe(400)
    expect(written).toHaveLength(0)
  })

  it('refuses a hospital the caller does not belong to', async () => {
    requireRole.mockResolvedValue({ caller: { role: 'front_desk', hospitalId: 'OTHER', clinicId: null } })
    const res = await PATCH(req({ bedsFree: 1, bedsTotal: 2 }), ctx)
    expect(res.status).toBe(403)
    expect(written).toHaveLength(0)
  })
})
