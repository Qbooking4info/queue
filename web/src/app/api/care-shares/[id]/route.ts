import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import {
  mayAct, normaliseScope, MAX_SHARE_DAYS, DEFAULT_SHARE_DAYS, type ShareScope,
} from '@/lib/care-shares'

/**
 * PATCH /api/care-shares/[id]
 *   { action: 'accept' | 'decline' | 'revoke' | 'scope' | 'renew', scope?, days? }
 *
 * One route for every state change, because every one of them has to answer the
 * same question first -- which side of this share is the caller -- and splitting
 * it across five routes means answering that five times, with five chances to
 * answer it differently.
 *
 * The permission matrix itself lives in lib/care-shares' mayAct, so the rule
 * that only the patient may widen a scope is stated once, in a function a test
 * can call without a request.
 */
export async function OPTIONS() {
  return corsOptions()
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const res = await handlePATCH(req, ctx)
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

async function handlePATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id, full_name').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  const body = (await req.json().catch(() => ({}))) as
    { action?: string; scope?: string; days?: number }
  const action = body.action as 'accept' | 'decline' | 'revoke' | 'scope' | 'renew' | undefined
  if (!action || !['accept', 'decline', 'revoke', 'scope', 'renew'].includes(action)) {
    return Errors.validation('Unknown action.')
  }

  const { data: share } = await db
    .from('care_progress_shares')
    .select('id, patient_id, recipient_id, scope, status, expires_at')
    .eq('id', id)
    .maybeSingle()
  if (!share) return Errors.notFound('Share')

  const row = share as {
    id: string; patient_id: string; recipient_id: string
    scope: ShareScope; status: string; expires_at: string
  }

  // Not found rather than forbidden for a stranger: telling an uninvolved
  // caller that this share id exists is itself a disclosure.
  const side = row.patient_id === me.id ? 'patient' : row.recipient_id === me.id ? 'recipient' : null
  if (!side) return Errors.notFound('Share')

  const target = action === 'scope' ? normaliseScope(body.scope) : row.scope
  const allowed = mayAct(action, side, { from: row.scope, to: target })
  if (!allowed.ok) return Errors.forbidden(allowed.reason)

  // ── the state machine ──────────────────────────────────────────────────────
  // Terminal states are terminal. Re-accepting a revoked share would be the one
  // way to resurrect access the patient had already taken away.
  if (['revoked', 'declined', 'expired'].includes(row.status) && action !== 'revoke') {
    return Errors.conflict('This share has already ended. Ask for a new one.')
  }

  const patch: Record<string, unknown> = {}

  if (action === 'accept') {
    if (row.status !== 'pending') return Errors.conflict('This share is not waiting to be accepted.')
    if (new Date(row.expires_at) <= new Date()) {
      return Errors.conflict('This invitation has expired. Ask them to send a new one.')
    }
    patch.status = 'active'
    patch.accepted_at = new Date().toISOString()
  } else if (action === 'decline') {
    if (row.status !== 'pending') return Errors.conflict('This share is not waiting to be accepted.')
    patch.status = 'declined'
    patch.ended_at = new Date().toISOString()
    patch.ended_by = me.id
  } else if (action === 'revoke') {
    patch.status = 'revoked'
    patch.ended_at = new Date().toISOString()
    patch.ended_by = me.id
  } else if (action === 'scope') {
    if (target === row.scope) return NextResponse.json({ ok: true, scope: target })
    patch.scope = target
  } else if (action === 'renew') {
    const days = Math.min(MAX_SHARE_DAYS, Math.max(1, Math.round(Number(body.days) || DEFAULT_SHARE_DAYS)))
    // Measured from now, not from the old expiry: renewing a share that lapsed
    // last month should not give it a window that has already gone by.
    patch.expires_at = new Date(Date.now() + days * 86_400_000).toISOString()
    if (row.status === 'expired') patch.status = 'active'
  }

  const { error } = await db.from('care_progress_shares').update(patch as never).eq('id', id)
  if (error) return Errors.internal(error.message)

  // The trigger on the table writes the audit event; nothing here needs to.
  // Notifying the other side is this route's job, because the trigger has no
  // business sending messages.
  await notifyOtherSide(db, action, row, side, me.full_name)

  return NextResponse.json({ ok: true, ...patch })
}

async function notifyOtherSide(
  db: ReturnType<typeof createAdminClient>,
  action: string,
  row: { patient_id: string; recipient_id: string },
  side: 'patient' | 'recipient',
  actorName: string | null,
) {
  const who = actorName ?? 'Someone'
  const to = side === 'patient' ? row.recipient_id : row.patient_id

  // Only the changes the other side would want to know about. A scope narrowing
  // or a renewal is housekeeping; telling somebody their access was reduced by
  // one rung is a message that invites an awkward conversation and serves no
  // purpose, since the screen simply shows less.
  const msg: Record<string, { title: string; body: string } | undefined> = {
    accept: {
      title: 'Care progress share accepted',
      body: `${who} accepted, and can now see how you are keeping your care plan.`,
    },
    decline: {
      title: 'Care progress share declined',
      body: `${who} declined your request to share your care progress.`,
    },
    revoke: side === 'patient'
      ? { title: 'Care progress no longer shared', body: `${who} has stopped sharing their care progress with you.` }
      : { title: 'Care progress share ended', body: `${who} has stopped looking at your care progress.` },
  }

  const m = msg[action]
  if (!m) return

  await db.from('notifications').insert({
    user_id: to,
    type: 'care_share_update',
    title: m.title,
    body: m.body,
    data: { action },
    sent_via: ['in_app'],
  } as never).then(() => undefined, () => undefined)
}
