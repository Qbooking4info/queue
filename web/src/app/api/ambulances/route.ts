import { NextRequest, NextResponse } from 'next/server'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { requireRole } from '@/lib/supabase/auth-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadHospitalTransports } from '@/lib/hospital-transports'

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

export async function GET(req: NextRequest) {
  return withCors(await handleGET(req))
}


/**
 * GET /api/ambulances
 *
 * A hospital's ambulance desk: patients inbound to it, plus its own fleet's jobs
 * (see loadHospitalTransports). Existed as a query inside
 * dashboard/ambulances/page.tsx (a server component, using the admin client
 * directly) with no REST equivalent -- fine for the web dashboard, but left
 * the Hospital mobile app with nothing to call. Same query, same scoping,
 * exposed so mobile can reach it with its Bearer JWT the way it already
 * reaches PATCH /api/appointments/[id] etc.
 *
 * No super_admin here on purpose -- unlike every other role in requireRole(),
 * a super_admin's CallerInfo carries no hospitalId (the web dashboard resolves
 * which hospital they're looking at through a separate cookie-based
 * impersonation flow, not this bearer-token path), so scoping this query by
 * caller.hospitalId would silently query for `undefined` if it were allowed
 * through. Matches dashboard/ambulances/page.tsx's own role gate, which has
 * no super_admin case either -- that flow goes through /dashboard/hospitals
 * instead.
 */
async function handleGET(req: NextRequest) {
  const auth = await requireRole(['hospital_admin', 'front_desk'], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth
  if (!caller.hospitalId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const db = createAdminClient()

  const { requests, error } = await loadHospitalTransports(db, caller.hospitalId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ requests })
}
