import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { requireRole } from '@/lib/supabase/auth-server'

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


async function handlePOST(req: NextRequest) {
  const auth = await requireRole(['super_admin', 'hospital_admin', 'clinic_admin'], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth
  const db = createAdminClient()
  try {
    const { staffId, newPassword } = await req.json()
    if (!staffId || !newPassword) {
      return NextResponse.json({ error: 'staffId and newPassword required' }, { status: 400 })
    }
    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
    }

    // Resolve: clinic_admins.id → users.auth_id
    const { data: caRow } = await db
      .from('clinic_admins')
      .select('user_id, hospital_id, clinic_id')
      .eq('id', staffId)
      .single()
    if (!caRow) return NextResponse.json({ error: 'Staff not found' }, { status: 404 })

    // staffId comes from the request body. Without this comparison any hospital
    // or clinic admin could reset the password of any staff member at any OTHER
    // hospital and sign in as them, inheriting their access to that hospital's
    // patient records. Mirrors the check already present on the sibling handler
    // at clinic-staff/route.ts:117.
    if (caller.role !== 'super_admin' && caller.hospitalId !== caRow.hospital_id) {
      return NextResponse.json({ error: "Cannot reset another hospital's staff password" }, { status: 403 })
    }
    // A clinic admin manages only their own clinic's staff (PATCH/DELETE on the
    // sibling route already enforce this; reset is the one that hands out a login).
    if (caller.role === 'clinic_admin' && (!caller.clinicId || caller.clinicId !== caRow.clinic_id)) {
      return NextResponse.json({ error: "Cannot reset another clinic's staff password" }, { status: 403 })
    }

    const { data: userRow } = await db
      .from('users')
      .select('auth_id')
      .eq('id', caRow.user_id)
      .single()
    if (!userRow?.auth_id) return NextResponse.json({ error: 'No login account found for this staff member' }, { status: 404 })

    const { error } = await db.auth.admin.updateUserById(userRow.auth_id, { password: newPassword })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ success: true })
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
