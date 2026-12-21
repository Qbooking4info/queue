import { getServerUser } from '@/lib/supabase/auth-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { Errors } from '@/lib/api-error'
import { checkRateLimit } from '@/lib/rate-limit'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'

// Called cross-origin by the doctor/hospital/ambulance Expo apps running in a
// browser (e.g. localhost:8096 -> localhost:3000) -- needs real CORS handling
// (preflight OPTIONS + headers on every response), same as virtual/token. This
// was missing entirely: the route worked fine called from a real native build
// (CORS is a browser-only restriction, native fetch() ignores it), so hospital
// registration from the web-hosted app silently failed with "Failed to fetch"
// the moment the browser's preflight OPTIONS came back with no
// Access-Control-Allow-Origin header, blocking the real POST from ever going out.
export async function OPTIONS() {
  return corsOptions()
}

export async function POST(req: NextRequest) {
  const res = await handlePOST(req)
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getServerUser(req)
    if (!user) return Errors.unauthenticated()

    // All DB writes use service role — bypasses RLS safely server-side
    const db = createAdminClient()

    // 5 onboarding attempts per user per hour
    const allowed = await checkRateLimit(db, `onboarding:${user.id}`, 5, 3600)
    if (!allowed) return Errors.forbidden('Too many onboarding attempts. Please wait before trying again.')
    const body = await req.json()
    const {
      name, type, ownership, description,
      ownerName, ownerPhone, ownerEmail,
      registrationNumber, mdcnNumber,
      address, city, state, phone, email, whatsapp, latitude, longitude,
      clinicModel, clinics,
      accepts_virtual, emergency_hours, is_24_hours, approvalMode,
      specialtyIds, hours, planId,
    } = body

    // Ensure public profile row exists
    let { data: profile } = await db.from('users').select('id').eq('auth_id', user.id).single()
    if (!profile) {
      const { data: np, error: pErr } = await db
        .from('users')
        .insert({
          auth_id: user.id, full_name: user.user_metadata?.full_name ?? 'Admin', email: user.email ?? '',
          // Personal details captured on the app's sign-up screen (stored on the auth user).
          title: user.user_metadata?.title ?? null, gender: user.user_metadata?.gender ?? null,
          date_of_birth: user.user_metadata?.date_of_birth || null,
          country: user.user_metadata?.country ?? null, state: user.user_metadata?.state ?? null,
          // The three name parts the app collected at sign-up (20261218000001).
          // Trimmed to NULL when absent: the column CHECK wants at least one char.
          first_name:  (user.user_metadata?.first_name  as string | undefined)?.trim() || null,
          middle_name: (user.user_metadata?.middle_name as string | undefined)?.trim() || null,
          last_name:   (user.user_metadata?.last_name   as string | undefined)?.trim() || null,
        } as never)
        .select('id').single()
      if (pErr) return Errors.internal(pErr.message)
      profile = np
    }

    // BH7: block super_admins from onboarding hospitals — they have no operational hospital context
    const { data: paRow } = await db
      .from('platform_admins')
      .select('id')
      .eq('user_id', profile!.id)
      .eq('is_active', true)
      .maybeSingle()
    if (paRow) {
      return Errors.forbidden('Super admins are not permitted to onboard hospitals via this flow.')
    }

    // Prevent spam: each user can only own one hospital
    const { data: existingAdmin } = await db
      .from('hospital_admins')
      .select('id')
      .eq('user_id', profile!.id)
      .limit(1)
      .maybeSingle()
    if (existingAdmin) {
      return Errors.forbidden('Your account is already associated with a hospital. Contact support to register an additional hospital.')
    }

    // BM8: planId is required — every hospital must have a subscription from day one.
    // If not provided, auto-assign the free/starter plan; if none exists return 400.
    //
    // subscription_plans has no `slug` column -- confirmed live against the actual
    // table (id, name, display_name, price_monthly, ...) -- so the `slug.ilike...`
    // conditions this .or() used to carry made the whole query error out. That error
    // was silently discarded (only `data` was destructured), leaving defaultPlan
    // always undefined and every onboarding with no planId hitting the 400 below,
    // even though a real "starter" plan exists and matches the name-based half of
    // the filter just fine.
    let resolvedPlanId: string | null = planId ?? null
    if (!resolvedPlanId) {
      const { data: defaultPlan } = await db
        .from('subscription_plans')
        .select('id')
        .or('name.ilike.%free%,name.ilike.%starter%')
        .eq('is_active', true)
        .limit(1)
        .maybeSingle()
      resolvedPlanId = defaultPlan?.id ?? null
    }
    if (!resolvedPlanId) {
      return NextResponse.json({ error: 'planId is required' }, { status: 400 })
    }

    // Both clients send the canonical vocabulary, but this route is a public
    // endpoint and hospitals_type_check would reject anything else with a raw
    // Postgres error. Coerce instead, so an older mobile build that still sends
    // 'General' registers as a hospital rather than failing at the last step.
    const VALID_TYPES = ['hospital','clinic','specialist_center','diagnostic','teaching','maternity']
    // Mirrors packages/shared/lib/hospitalOwnership.ts and the
    // hospitals_ownership_check constraint (20261219000001). 'company' and
    // 'school' cover the employer-run and institution-run clinics that used to
    // be mis-recorded as 'private'.
    const VALID_OWNERSHIP = ['private','company','school','federal','state','lga','military','mission','ngo']
    const resolvedType = VALID_TYPES.includes(type) ? type : 'hospital'
    const resolvedOwnership = VALID_OWNERSHIP.includes(ownership) ? ownership : null

    // The proprietor is optional everywhere and meaningless for a government
    // facility, so it is dropped rather than stored for those categories --
    // otherwise a mis-tap on the register screen leaves a stray name on a state
    // hospital's record with nothing to explain it.
    const ownerAllowed = ['private','company','school','mission','ngo'].includes(resolvedOwnership ?? '')
    const text = (v: unknown, max: number) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
    const resolvedOwner = ownerAllowed
      ? {
          owner_name:  text(ownerName, 120),
          owner_phone: text(ownerPhone, 32),
          owner_email: text(ownerEmail, 160)?.toLowerCase() ?? null,
        }
      : { owner_name: null, owner_phone: null, owner_email: null }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Date.now().toString(36)

    const { data: hospital, error: hErr } = await db.from('hospitals').insert({
      name, slug, type: resolvedType, ownership: resolvedOwnership,
      ...resolvedOwner,
      description: description || null,
      address, city, state,
      // Captured at onboarding because everything location-aware depends on it:
      // ambulance dispatch ranks candidates by distance to the destination
      // hospital, and the patient directory sorts by proximity. Backfilling
      // later means geocoding a free-text address nobody can verify — the two
      // hospitals already in production have no coordinates, and their
      // addresses geocode to the wrong part of Lagos or not at all.
      latitude:  typeof latitude  === 'number' ? latitude  : null,
      longitude: typeof longitude === 'number' ? longitude : null,
      phone: phone || null, email: email || null, whatsapp: whatsapp || null,
      accepts_virtual: accepts_virtual ?? false,
      emergency_hours: emergency_hours ?? false,
      // Mobile has collected these since the 8-step flow shipped, but they were
      // never destructured or inserted here — every mobile registration silently
      // saved the column defaults instead of what the admin chose.
      is_24_hours: is_24_hours ?? false,
      approval_mode: approvalMode === 'manual' ? 'manual' : 'auto',
      registration_number: registrationNumber || null,
      mdcn_accreditation: mdcnNumber || null,
      clinic_model: clinicModel ?? 'single',
      is_verified: false,
    }).select('id').single()
    if (hErr) return Errors.internal(hErr.message)

    // Link admin as owner
    await db.from('hospital_admins').insert({
      hospital_id: hospital.id,
      user_id: profile.id,
      role: 'owner',
    })

    // Save specialties
    if (specialtyIds?.length > 0) {
      await db.from('hospital_specialties').insert(
        specialtyIds.map((sid: string) => ({ hospital_id: hospital.id, specialty_id: sid }))
      )
    }

    // Save operating hours
    const openHours = (hours ?? []).filter((h: { closed: boolean }) => !h.closed)
    if (openHours.length > 0) {
      await db.from('hospital_operating_hours').insert(
        openHours.map((h: { day: number; open: string; close: string }) => ({
          hospital_id: hospital.id, day_of_week: h.day, open_time: h.open, close_time: h.close,
        }))
      )
    }

    // BM8: always create a subscription row — every hospital must have one
    await db.from('hospital_subscriptions').insert({
      hospital_id: hospital.id, plan_id: resolvedPlanId, status: 'trialing',
      trial_ends_at: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    })

    // Save clinics (multi-clinic model) — requires hospital_clinics table
    if (clinicModel === 'multi' && Array.isArray(clinics) && clinics.length > 0) {
      const validClinics = (clinics as { id: string; name: string; description: string }[])
        .filter(c => c.name?.trim())
      if (validClinics.length > 0) {
        // Use raw SQL via RPC in case the table was just created
        const { error: clinicErr } = await db.from('hospital_clinics').insert(
          validClinics.map((c, i) => ({
            hospital_id: hospital.id,
            name: c.name.trim(),
            description: c.description?.trim() || null,
            sort_order: i,
            is_active: true,
          }))
        )
        // Non-fatal: table may not exist yet — log but don't fail onboarding
        if (clinicErr) {
          console.warn('hospital_clinics insert failed (run migration?):', clinicErr.message)
        }
      }
    }

    return NextResponse.json({ success: true, hospitalId: hospital.id })
  } catch (e: unknown) {
    return Errors.internal(e instanceof Error ? e.message : String(e))
  }
}
