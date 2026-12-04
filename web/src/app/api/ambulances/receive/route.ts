import { NextRequest, NextResponse } from 'next/server'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { requireRole } from '@/lib/supabase/auth-server'
import { createAdminClient } from '@/lib/supabase/admin'

// Called cross-origin by the Expo apps. Every request they send carries an
// Authorization header, which is not CORS-safelisted, so even a GET triggers a
// preflight OPTIONS -- and a preflight that comes back without the Allow-*
// headers fails the real request before it is ever sent. The app sees a bare
// "Failed to fetch" with no status and no server log, which is indistinguishable
// from the network being down.
export async function OPTIONS() {
  return corsOptions()
}

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

export async function POST(req: NextRequest) {
  return withCors(await handlePOST(req))
}


/**
 * POST /api/ambulances/receive   { requestId }
 *
 * The receiving hospital confirms the patient has been handed over, which
 * completes the trip (disposition 'transported') and frees the ambulance.
 * hospital_receive_transport() only accepts a request whose destination is
 * the caller's hospital and that is transporting or arrived.
 */
async function handlePOST(req: NextRequest) {
  const auth = await requireRole(['hospital_admin', 'front_desk'], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth
  if (!caller.hospitalId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => null) as { requestId?: string } | null
  if (!body?.requestId) return NextResponse.json({ error: 'requestId is required' }, { status: 400 })

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id').eq('auth_id', caller.authId).single()

  // Not in the generated types yet (migration 20261013000005).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db as any).rpc('hospital_receive_transport', {
    p_request_id: body.requestId,
    p_hospital_id: caller.hospitalId,
    p_actor_user_id: me?.id ?? null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'This ambulance is not arriving at your hospital, or the trip is already closed.' }, { status: 409 })
  return NextResponse.json({ ok: true })
}
