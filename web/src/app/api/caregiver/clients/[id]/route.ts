import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import {
  mayActOnAssignment, normaliseAssignmentScope, type AssignmentAction,
} from '@/lib/caregiver-assignments'

/**
 * PATCH /api/caregiver/clients/[id]
 *   { action: 'accept' | 'decline' | 'end' | 'scope', scope? }
 *
 * The invited side accepts or declines; either side ends it; only the client
 * changes the scope. Who may do what is decided by mayActOnAssignment, so the
 * rule is testable without a request and is stated in exactly one place.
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

  const body = (await req.json().catch(() => ({}))) as { action?: string; scope?: string }
  const action = body.action as AssignmentAction | undefined
  if (!action || !['accept', 'decline', 'end', 'scope'].includes(action)) {
    return Errors.validation('Unknown action.')
  }

  const { data: row } = await db
    .from('caregiver_assignments')
    .select('id, caregiver_id, client_id, status, scope, invited_by, caregiver:caregivers!caregiver_assignments_caregiver_id_fkey(user_id)')
    .eq('id', id)
    .maybeSingle()
  if (!row) return Errors.notFound('Assignment')

  const a = row as unknown as {
    id: string; caregiver_id: string; client_id: string; status: string
    scope: string; invited_by: 'caregiver' | 'client'
    caregiver: { user_id: string } | null
  }

  // Not found rather than forbidden for an uninvolved caller: confirming that
  // this assignment id exists would say that those two people have a care
  // relationship, which is itself private.
  const side = a.client_id === me.id ? 'client'
    : a.caregiver?.user_id === me.id ? 'caregiver'
    : null
  if (!side) return Errors.notFound('Assignment')

  const allowed = mayActOnAssignment(action, side, a.invited_by)
  if (!allowed.ok) return Errors.forbidden(allowed.reason)

  if (['declined', 'ended'].includes(a.status) && action !== 'end') {
    return Errors.conflict('This link has already ended.')
  }

  const now = new Date().toISOString()
  const patch: Record<string, unknown> = {}

  if (action === 'accept') {
    if (a.status !== 'pending') return Errors.conflict('This is not waiting to be accepted.')
    patch.status = 'active'
    patch.accepted_at = now
  } else if (action === 'decline') {
    if (a.status !== 'pending') return Errors.conflict('This is not waiting to be accepted.')
    patch.status = 'declined'
    patch.ended_at = now
    patch.ended_by = me.id
  } else if (action === 'end') {
    patch.status = 'ended'
    patch.ended_at = now
    patch.ended_by = me.id
  } else {
    const scope = normaliseAssignmentScope(body.scope)
    if (scope === a.scope) return NextResponse.json({ ok: true, scope })
    patch.scope = scope
  }

  const { error } = await db.from('caregiver_assignments').update(patch as never).eq('id', id)
  if (error) return Errors.internal(error.message)

  const to = side === 'client' ? a.caregiver?.user_id : a.client_id
  if (to) {
    const who = me.full_name ?? 'The other person'
    const msg: Partial<Record<AssignmentAction, { title: string; body: string }>> = {
      accept:  { title: 'Caregiver link accepted', body: `${who} accepted the caregiver link.` },
      decline: { title: 'Caregiver link declined', body: `${who} declined the caregiver link.` },
      end:     { title: 'Caregiver link ended', body: `${who} has ended the caregiver link.` },
      scope:   {
        title: 'Caregiver permissions changed',
        body: patch.scope === 'monitor_record'
          ? `${who} has allowed you to record readings and tick tasks on their behalf.`
          : `${who} has changed your access to watch-only.`,
      },
    }
    const m = msg[action]
    if (m) {
      await db.from('notifications').insert({
        user_id: to,
        type: 'caregiver_update',
        title: m.title,
        body: m.body,
        data: { assignmentId: id, action },
        sent_via: ['in_app'],
      } as never).then(() => undefined, () => undefined)
    }
  }

  return NextResponse.json({ ok: true, ...patch })
}
