import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { checkRateLimit } from '@/lib/rate-limit'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import {
  SCOPES, MAX_SHARE_DAYS, DEFAULT_SHARE_DAYS, MAX_ACTIVE_SHARES,
  type ShareScope, normaliseScope, normaliseRelation,
} from '@/lib/care-shares'

/**
 * GET  /api/care-shares        every share this user is on, either direction.
 * POST /api/care-shares        { code, scope, relation?, days?, note? }
 *                              invite the holder of `code` to see my progress.
 *
 * Patient-authed (getServerUser), not requireRole: both parties are patients,
 * and no staff role is involved on either side. Same shape as dependent
 * linking, which this deliberately mirrors -- it is the same six-character
 * patient_code, looked up the same way, rate-limited for the same reason.
 *
 * Writes live here rather than in an RLS policy because two of the rules are
 * not row predicates: the lookup has to be rate-limited or the endpoint
 * enumerates account names from a 31-character alphabet, and the recipient must
 * never be able to widen their own scope.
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

  const { data, error } = await db
    .from('care_progress_shares')
    .select(`id, patient_id, recipient_id, scope, status, relation, invited_at, accepted_at,
             expires_at, note,
             patient:users!care_progress_shares_patient_id_fkey(full_name, patient_code),
             recipient:users!care_progress_shares_recipient_id_fkey(full_name, patient_code)`)
    .or(`patient_id.eq.${me.id},recipient_id.eq.${me.id}`)
    .order('invited_at', { ascending: false })
    .limit(200)

  if (error) return Errors.internal(error.message)

  type Row = {
    id: string; patient_id: string; recipient_id: string; scope: ShareScope; status: string
    relation: string | null; invited_at: string; accepted_at: string | null
    expires_at: string; note: string | null
    patient: { full_name: string | null; patient_code: string | null } | null
    recipient: { full_name: string | null; patient_code: string | null } | null
  }

  const shares = ((data ?? []) as unknown as Row[]).map(s => {
    const incoming = s.recipient_id === me.id
    // The other party, whichever side the caller is on, so one list shape works
    // for both directions. A screen that had to pick the right name per row
    // would get it wrong for the one case that matters least and is tested least.
    const other = incoming ? s.patient : s.recipient
    return {
      ...s,
      // A share whose expiry has passed reads as expired here even if no sweep
      // has flipped the column yet. The access decision is made by
      // shared_with_me() in SQL, which applies the same cutoff, so showing
      // 'active' would be the list disagreeing with the data it describes.
      status: s.status === 'active' && new Date(s.expires_at) <= new Date() ? 'expired' : s.status,
      otherName: other?.full_name ?? null,
      otherCode: other?.patient_code ?? null,
      incoming,
    }
  })

  return NextResponse.json({ shares })
}

async function handlePOST(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id, full_name').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  const body = (await req.json().catch(() => ({}))) as {
    code?: string; scope?: string; relation?: string; days?: number; note?: string
  }

  const code = body.code?.trim().toUpperCase()
  if (!code || code.length !== 6) return Errors.validation('A Patient ID is six characters.')

  // Shares are created by typing somebody's ID, so the endpoint is an oracle
  // for "is this a real account" unless it is bounded. Lower than the lookup
  // limit because creating one is a deliberate act, not browsing.
  if (!(await checkRateLimit(db, `care-share-invite:${me.id}`, 10, 3600))) {
    return Errors.forbidden('Too many sharing invitations. Please try again later.')
  }

  const scope = normaliseScope(body.scope)
  const relation = normaliseRelation(body.relation)
  const days = Math.min(MAX_SHARE_DAYS, Math.max(1, Math.round(Number(body.days) || DEFAULT_SHARE_DAYS)))

  const { data: recipient } = await db
    .from('users').select('id, full_name').eq('patient_code', code).maybeSingle()
  if (!recipient) return Errors.notFound('No account found with that Patient ID')
  if (recipient.id === me.id) return Errors.validation('You cannot share with yourself.')

  // A ceiling on live shares. Not a technical limit -- it is the point at which
  // somebody has stopped choosing who sees their health record and started
  // broadcasting it, and the ceiling is the only thing in the design that
  // notices.
  const { count } = await db
    .from('care_progress_shares')
    .select('id', { count: 'exact', head: true })
    .eq('patient_id', me.id)
    .in('status', ['pending', 'active'])
  if ((count ?? 0) >= MAX_ACTIVE_SHARES) {
    return Errors.validation(
      `You are already sharing with ${MAX_ACTIVE_SHARES} people. Stop one before adding another.`,
    )
  }

  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString()

  const { data: made, error } = await db
    .from('care_progress_shares')
    .insert({
      patient_id: me.id,
      recipient_id: recipient.id,
      scope,
      relation,
      status: 'pending',
      expires_at: expiresAt,
      note: body.note?.trim()?.slice(0, 300) || null,
    } as never)
    .select('id')
    .single()

  if (error) {
    // care_progress_shares_one_live
    if (error.code === '23505') {
      return Errors.conflict('You already have a share with that person. Stop it first to change it.')
    }
    return Errors.internal(error.message)
  }

  // Tell the recipient, because a pending share they never see is a share that
  // never becomes anything. In-app only: an invitation is not worth an SMS.
  await db.from('notifications').insert({
    user_id: recipient.id,
    type: 'care_share_invite',
    title: 'Someone wants to share their care progress',
    body: `${me.full_name ?? 'A patient'} would like you to see how they are keeping their care plan. `
      + 'You choose whether to accept.',
    data: { shareId: (made as { id: string }).id, scope },
    sent_via: ['in_app'],
  } as never)

  return NextResponse.json({ id: (made as { id: string }).id, scope, expiresAt, scopes: SCOPES })
}
