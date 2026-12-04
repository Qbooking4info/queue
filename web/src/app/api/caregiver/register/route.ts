import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'

/**
 * POST /api/caregiver/register   { kind?: 'professional' | 'family', qualification? }
 * GET  /api/caregiver/register   the caller's caregiver record, or null.
 *
 * Becoming a caregiver is opt-in and self-service: a row in `caregivers` with a
 * Caregiver ID the person can quote to a client. It grants nothing on its own --
 * every client is a separate invitation that client has to accept.
 *
 * What this route deliberately does NOT do is verify a licence. `verification`
 * stays 'unverified' and the client-facing screens say so in those words. The
 * alternative -- quietly leaving the field at a value that reads as approved --
 * would have the app implying a check nobody performed, about somebody being
 * handed access to another person's health record.
 */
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

export async function POST(req: NextRequest) {
  return withCors(await handlePOST(req))
}

async function handleGET(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  const { data } = await db
    .from('caregivers')
    .select('id, caregiver_code, kind, qualification, verification, is_active')
    .eq('user_id', me.id)
    .maybeSingle()

  return NextResponse.json({ caregiver: data ?? null })
}

async function handlePOST(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  const body = (await req.json().catch(() => ({}))) as { kind?: string; qualification?: string }
  const kind = body.kind === 'family' ? 'family' : 'professional'
  const qualification = body.qualification?.trim().slice(0, 160) || null

  // Already one? Return it rather than erroring. The app calls this on first
  // entry into caregiver mode, and a 409 there would be an error screen for
  // somebody who is simply already registered.
  const { data: existing } = await db
    .from('caregivers')
    .select('id, caregiver_code, kind, qualification, verification, is_active')
    .eq('user_id', me.id)
    .maybeSingle()

  if (existing) {
    const row = existing as { id: string; is_active: boolean; caregiver_code: string }
    // Re-registering reactivates: somebody who stepped away and came back
    // should keep the ID their clients already have written down.
    if (!row.is_active) {
      await db.from('caregivers')
        .update({ is_active: true, updated_at: new Date().toISOString() } as never)
        .eq('id', row.id)
    }
    return NextResponse.json({ caregiver: { ...existing, is_active: true }, code: row.caregiver_code })
  }

  const { data: made, error } = await db
    .from('caregivers')
    .insert({ user_id: me.id, kind, qualification } as never)
    .select('id, caregiver_code, kind, qualification, verification, is_active')
    .single()

  if (error) return Errors.internal(error.message)

  const row = made as unknown as { caregiver_code: string }
  return NextResponse.json({ caregiver: made, code: row.caregiver_code })
}
