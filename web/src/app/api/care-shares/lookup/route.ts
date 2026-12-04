import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { checkRateLimit } from '@/lib/rate-limit'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'

/**
 * GET /api/care-shares/lookup?code=XXXXXX
 *
 * Who a Patient ID belongs to, so the patient confirms the person before
 * sharing their health record with them. The confirmation step is the whole
 * reason this exists separately from POST /api/care-shares: a six-character
 * code is one fat-fingered character away from a stranger, and a share created
 * without the name shown is a share sent to whoever that typo named.
 *
 * Returns the name and nothing else. Not the phone, not the date of birth, not
 * the email -- unlike dependent linking, which needs the date of birth to
 * decide whether the account is a minor. Nothing here turns on any of that, so
 * nothing here discloses it.
 */
export async function OPTIONS() {
  return corsOptions()
}

export async function GET(req: NextRequest) {
  const res = await handleGET(req)
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

async function handleGET(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const code = new URL(req.url).searchParams.get('code')?.trim().toUpperCase()
  if (!code || code.length !== 6) return Errors.validation('A Patient ID is six characters.')

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  // The alphabet is 31 characters over 6 positions, which is large, but a
  // lookup endpoint that returns a real name is still an enumeration oracle
  // given enough requests. Thirty an hour is far more than anyone legitimately
  // typing in an ID they were given needs.
  if (!(await checkRateLimit(db, `care-share-lookup:${me.id}`, 30, 3600))) {
    return Errors.forbidden('Too many lookups. Please try again later.')
  }

  const { data: account } = await db
    .from('users')
    .select('id, full_name, patient_code')
    .eq('patient_code', code)
    .maybeSingle()

  if (!account) return Errors.notFound('No account found with that Patient ID')
  if (account.id === me.id) return Errors.validation('That is your own Patient ID.')

  return NextResponse.json({
    id: account.id,
    name: account.full_name,
    code: account.patient_code,
  })
}
