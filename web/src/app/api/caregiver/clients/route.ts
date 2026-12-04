import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { checkRateLimit } from '@/lib/rate-limit'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { normaliseAssignmentScope, MAX_CLIENTS_PER_CAREGIVER } from '@/lib/caregiver-assignments'

/**
 * GET  /api/caregiver/clients[?as=client]
 *      as omitted  -- my clients, as a caregiver.
 *      as=client   -- my caregivers, as a patient.
 *
 * POST /api/caregiver/clients
 *      { code, as: 'caregiver' | 'client', scope?, relationship?, note? }
 *      Invite the other side. A caregiver supplies a client's Patient ID; a
 *      patient supplies a caregiver's Caregiver ID. Which code is being looked
 *      up follows from `as`, and `as` is checked against who the caller is --
 *      claiming to be a caregiver does not make you one.
 *
 * Both directions share one route because they are one relationship read from
 * two ends, and the alternative (two routes) means two implementations of
 * "which rows is this person on", which is exactly the sort of pair that drifts.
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

const SELECT = `id, caregiver_id, client_id, status, scope, invited_by, relationship, note,
  invited_at, accepted_at,
  client:users!caregiver_assignments_client_id_fkey(full_name, patient_code),
  caregiver:caregivers!caregiver_assignments_caregiver_id_fkey(caregiver_code, verification, qualification,
    user:users!caregivers_user_id_fkey(full_name))`

type Row = {
  id: string; caregiver_id: string; client_id: string; status: string; scope: string
  invited_by: string; relationship: string | null; note: string | null
  invited_at: string; accepted_at: string | null
  client: { full_name: string | null; patient_code: string | null } | null
  caregiver: {
    caregiver_code: string | null; verification: string | null; qualification: string | null
    user: { full_name: string | null } | null
  } | null
}

function shape(rows: Row[]) {
  return rows.map(r => ({
    id: r.id,
    caregiver_id: r.caregiver_id,
    client_id: r.client_id,
    status: r.status,
    scope: r.scope,
    invited_by: r.invited_by,
    relationship: r.relationship,
    note: r.note,
    invited_at: r.invited_at,
    accepted_at: r.accepted_at,
    clientName: r.client?.full_name ?? null,
    clientCode: r.client?.patient_code ?? null,
    caregiverName: r.caregiver?.user?.full_name ?? null,
    caregiverCode: r.caregiver?.caregiver_code ?? null,
    // Carried through so the client's screen can say "not verified by Queue"
    // rather than presenting an unchecked stranger as vetted.
    caregiverVerification: r.caregiver?.verification ?? 'unverified',
    caregiverQualification: r.caregiver?.qualification ?? null,
  }))
}

async function handleGET(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const asClient = new URL(req.url).searchParams.get('as') === 'client'
  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  let q = db.from('caregiver_assignments').select(SELECT)
    .in('status', ['pending', 'active'])
    .order('invited_at', { ascending: false })
    .limit(300)

  if (asClient) {
    q = q.eq('client_id', me.id)
  } else {
    const { data: cg } = await db.from('caregivers').select('id').eq('user_id', me.id).maybeSingle()
    // Not an error: somebody who has not registered as a caregiver has no
    // clients, which is a legitimate empty state and not a failure.
    if (!cg) return NextResponse.json({ assignments: [] })
    q = q.eq('caregiver_id', (cg as { id: string }).id)
  }

  const { data, error } = await q
  if (error) return Errors.internal(error.message)
  return NextResponse.json({ assignments: shape((data ?? []) as unknown as Row[]) })
}

async function handlePOST(req: NextRequest) {
  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const db = createAdminClient()
  const { data: me } = await db.from('users').select('id, full_name').eq('auth_id', user.id).single()
  if (!me) return Errors.notFound('User')

  const body = (await req.json().catch(() => ({}))) as {
    code?: string; as?: string; scope?: string; relationship?: string; note?: string
  }
  const code = body.code?.trim().toUpperCase()
  if (!code || code.length !== 6) return Errors.validation('An ID is six characters.')

  const as = body.as === 'client' ? 'client' : 'caregiver'
  const scope = normaliseAssignmentScope(body.scope)

  if (!(await checkRateLimit(db, `caregiver-invite:${me.id}`, 20, 3600))) {
    return Errors.forbidden('Too many invitations. Please try again later.')
  }

  let caregiverId: string
  let clientId: string
  let notify: string

  if (as === 'caregiver') {
    // The caller claims to be the caregiver. Verified, not taken on trust: this
    // is the direction that reaches into somebody else's record.
    const { data: cg } = await db
      .from('caregivers').select('id, is_active').eq('user_id', me.id).maybeSingle()
    const row = cg as { id: string; is_active: boolean } | null
    if (!row || !row.is_active) {
      return Errors.forbidden('Register as a caregiver before adding clients.')
    }

    const { data: client } = await db
      .from('users').select('id').eq('patient_code', code).maybeSingle()
    if (!client) return Errors.notFound('No account found with that Patient ID')
    if ((client as { id: string }).id === me.id) {
      return Errors.validation('You cannot be your own client.')
    }

    const { count } = await db
      .from('caregiver_assignments')
      .select('id', { count: 'exact', head: true })
      .eq('caregiver_id', row.id)
      .in('status', ['pending', 'active'])
    if ((count ?? 0) >= MAX_CLIENTS_PER_CAREGIVER) {
      return Errors.validation(
        `You already have ${MAX_CLIENTS_PER_CAREGIVER} clients. End one before adding another.`,
      )
    }

    caregiverId = row.id
    clientId = (client as { id: string }).id
    notify = clientId
  } else {
    // The caller is the patient, inviting a caregiver by their Caregiver ID.
    const { data: cg } = await db
      .from('caregivers').select('id, user_id, is_active').eq('caregiver_code', code).maybeSingle()
    const row = cg as { id: string; user_id: string; is_active: boolean } | null
    if (!row || !row.is_active) return Errors.notFound('No caregiver found with that ID')
    if (row.user_id === me.id) return Errors.validation('That is your own Caregiver ID.')

    caregiverId = row.id
    clientId = me.id
    notify = row.user_id
  }

  const { data: made, error } = await db
    .from('caregiver_assignments')
    .insert({
      caregiver_id: caregiverId,
      client_id: clientId,
      // The side that did NOT invite is the side that has to accept, which is
      // what the PATCH route checks. Recording who invited is therefore part of
      // the permission model, not just history.
      invited_by: as,
      // A caregiver asking for access gets the watch-only scope whatever they
      // requested: the wider scope lets them write into a medical record, and
      // only the client can grant that. They raise it afterwards, from the
      // client's own screen.
      scope: as === 'client' ? scope : 'monitor',
      relationship: body.relationship?.trim().slice(0, 80) || null,
      note: body.note?.trim().slice(0, 300) || null,
      status: 'pending',
    } as never)
    .select('id')
    .single()

  if (error) {
    if (error.code === '23505') {
      return Errors.conflict('There is already a live link between you two.')
    }
    return Errors.internal(error.message)
  }

  await db.from('notifications').insert({
    user_id: notify,
    type: 'caregiver_invite',
    title: as === 'caregiver' ? 'A caregiver wants to monitor your care' : 'A patient has asked you to be their caregiver',
    body: as === 'caregiver'
      ? `${me.full_name ?? 'A caregiver'} has asked to follow your care plan and readings. You choose whether to accept, and what they can do.`
      : `${me.full_name ?? 'A patient'} has asked you to be their caregiver.`,
    data: { assignmentId: (made as { id: string }).id },
    sent_via: ['in_app'],
  } as never).then(() => undefined, () => undefined)

  return NextResponse.json({ id: (made as { id: string }).id })
}
