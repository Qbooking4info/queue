import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/supabase/auth-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { Errors } from '@/lib/api-error'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'

export async function OPTIONS() {
  return corsOptions()
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const OPEN_STATUSES = ['pending', 'pending_approval', 'confirmed', 'checked_in', 'in_progress']
const VALID_TYPES = ['in-person', 'virtual', 'home_visit']

function avgMinutes(secs: number[]): number | null {
  if (secs.length === 0) return null
  return Math.round((secs.reduce((sum, v) => sum + v, 0) / secs.length) / 60)
}

interface ApptRow {
  id: string
  status: string
  type: string
  appointment_date: string
  patient_id: string | null
  waiting_time_secs: number | null
  consult_duration_secs: number | null
}

// GET /api/doctors/me/stats?from&to&type
//
// "Everything about myself" for a doctor -- one person's practice, not one
// hospital's. A doctor can be linked to several hospitals (a `doctors` row
// each) and/or take fully independent bookings (doctor_user_id, no
// hospital_id at all -- see enforce_doctor_assignable's own split on this).
// Scoping by a single doctors.id or a single hospitalId, the way
// /api/appointments/stats does, would silently drop most of a multi-hospital
// or independent doctor's own history. This resolves every doctors.id row
// tied to the caller's own person (across every hospital) plus their direct
// user id, and unions across both.
//
// Deliberately no revenue/earnings figure here: that would need a different
// fee source per booking path (hospital-set opd_fee, the doctor's own
// consultation_fee on each hospital link, or doctor_profiles' virtual/
// home_visit fee for fully independent bookings) layered on top of a system
// that already labels its hospital-side revenue "estimated, not a settled
// ledger" -- multiplying that same uncertainty across several fee sources
// risks a doctor mistaking a rough guess for money actually received.
// Same shape the success path returns, for the case where a hospital filter matches
// none of the caller's links.
const EMPTY_RESPONSE = {
  total: 0, completed: 0, cancelled: 0, noShow: 0, open: 0, uniquePatients: 0,
  byType: { inPerson: 0, virtual: 0, homeVisit: 0 },
  avgWaitMinutes: null, avgConsultMinutes: null,
  rating: { avg: null, count: 0 }, monthly: [], daily: [],
}

export async function GET(req: NextRequest) {
  const res = await handleGET(req)
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

async function handleGET(req: NextRequest) {
  const auth = await requireRole(['doctor'], req)
  if (auth instanceof NextResponse) return auth
  const { caller } = auth

  const { searchParams } = new URL(req.url)
  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const type = searchParams.get('type')
  // Optional. Narrows to one of the caller's hospital links; omitted means every
  // link plus their direct bookings, which is the default this route was built for.
  const hospitalId = searchParams.get('hospitalId')
  if (!from || !to) return Errors.validation('from and to are required')
  if (type && !VALID_TYPES.includes(type)) return Errors.validation('type must be in-person, virtual or home_visit')

  const db = createAdminClient()

  const { data: profile } = await db.from('users').select('id').eq('auth_id', caller.authId).single()
  if (!profile) return Errors.notFound('User')
  const userId = profile.id

  let doctorQuery = db.from('doctors').select('id').eq('user_id', userId)
  if (hospitalId) doctorQuery = doctorQuery.eq('hospital_id', hospitalId)
  const { data: doctorRows } = await doctorQuery
  const doctorIds = (doctorRows ?? []).map((d: any) => d.id as string)

  // A hospital filter that matched none of the caller's links must return nothing,
  // not silently widen to every hospital. Without this guard an unknown hospitalId
  // would leave orParts holding only the direct-booking clause and quietly report
  // the doctor's direct work as if it were that hospital's.
  if (hospitalId && doctorIds.length === 0) {
    return NextResponse.json(EMPTY_RESPONSE)
  }

  const orParts = [
    ...(doctorIds.length ? [`doctor_id.in.(${doctorIds.join(',')})`, `assigned_doctor_id.in.(${doctorIds.join(',')})`] : []),
    // Direct bookings have no hospital at all, so they belong only to the
    // unfiltered view -- including them under a hospital filter would attribute
    // independent work to that hospital.
    ...(hospitalId ? [] : [`doctor_user_id.eq.${userId}`]),
  ]

  const fetchRange = async (rangeFrom: string, rangeTo: string, typeFilter?: string): Promise<ApptRow[]> => {
    const PAGE = 1000
    const rows: ApptRow[] = []
    for (let offset = 0; ; offset += PAGE) {
      let q = db.from('appointments')
        .select('id, status, type, appointment_date, patient_id, waiting_time_secs, consult_duration_secs')
        .gte('appointment_date', rangeFrom).lte('appointment_date', rangeTo)
        .or(orParts.join(','))
      if (typeFilter) q = q.eq('type', typeFilter)
      const { data, error } = await q.range(offset, offset + PAGE - 1) as { data: ApptRow[] | null; error: unknown }
      if (error) throw error
      const batch = data ?? []
      rows.push(...batch)
      if (batch.length < PAGE) break
    }
    return rows
  }

  try {
    const rows = await fetchRange(from, to, type ?? undefined)

    const completed = rows.filter(r => r.status === 'completed')
    const cancelled = rows.filter(r => r.status === 'cancelled').length
    const noShow = rows.filter(r => r.status === 'no_show').length
    const open = rows.filter(r => OPEN_STATUSES.includes(r.status)).length
    const uniquePatients = new Set(rows.map(r => r.patient_id).filter(Boolean)).size

    const byType = {
      inPerson: rows.filter(r => r.type === 'in-person').length,
      virtual:  rows.filter(r => r.type === 'virtual').length,
      homeVisit: rows.filter(r => r.type === 'home_visit').length,
    }

    const avgWaitMinutes = avgMinutes(rows.map(r => r.waiting_time_secs).filter((v): v is number => v != null))
    const avgConsultMinutes = avgMinutes(rows.map(r => r.consult_duration_secs).filter((v): v is number => v != null))

    let rating: { avg: number | null; count: number } = { avg: null, count: 0 }
    if (rows.length) {
      const ids = rows.map(r => r.id)
      const CHUNK = 300
      const ratings: number[] = []
      for (let i = 0; i < ids.length; i += CHUNK) {
        const { data: revs } = await db.from('reviews').select('rating').in('appointment_id', ids.slice(i, i + CHUNK))
        ;(revs ?? []).forEach((r: any) => { if (typeof r.rating === 'number') ratings.push(r.rating) })
      }
      if (ratings.length) rating = { avg: Math.round((ratings.reduce((s, v) => s + v, 0) / ratings.length) * 10) / 10, count: ratings.length }
    }

    // YTD monthly trend -- independent of the from/to range picker (same as
    // StaffAnalyticsScreen's own YTD chart), but still respects the type filter
    // so "show me only my virtual consults" reads consistently everywhere on
    // the page.
    const now = new Date()
    const year = now.getFullYear()
    const curMonth = now.getMonth()
    const pad = (n: number) => String(n).padStart(2, '0')
    const ytdRows = await fetchRange(`${year}-01-01`, `${year}-${pad(curMonth + 1)}-${pad(new Date(year, curMonth + 1, 0).getDate())}`, type ?? undefined)
    const counts = Array(curMonth + 1).fill(0)
    ytdRows.forEach(r => {
      const m = new Date(r.appointment_date + 'T00:00:00').getMonth()
      if (m <= curMonth) counts[m]++
    })
    const monthly = MONTH_NAMES.slice(0, curMonth + 1).map((m, i) => ({ month: m, count: counts[i] }))

    // Visits per day, for the chart the 2026-11-30 doctor handoff draws above
    // the monthly one. Binned from `rows`, which are already in hand, so this
    // costs no extra query -- and it deliberately covers the *last 14 days of
    // the selected range* rather than the last 14 days full stop, so the chart
    // cannot disagree with the figures above it when the doctor has picked a
    // month in the past.
    //
    // Every day in the window gets a row, including the zeros. A chart that
    // silently drops empty days closes the gaps and turns two quiet clinic days
    // into a smooth week, which is the opposite of what a doctor looks at this
    // for. The weekday initial is left to the client: the server does not know
    // the reader's locale.
    const DAYS = 14
    const dayCounts = new Map<string, number>()
    rows.forEach(r => {
      if (r.appointment_date) dayCounts.set(r.appointment_date, (dayCounts.get(r.appointment_date) ?? 0) + 1)
    })
    const rangeEnd = new Date(to + 'T00:00:00')
    const rangeStart = new Date(from + 'T00:00:00')
    const daily: { date: string; count: number }[] = []
    for (let i = DAYS - 1; i >= 0; i--) {
      const d = new Date(rangeEnd)
      d.setDate(d.getDate() - i)
      if (d < rangeStart) continue
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      daily.push({ date: key, count: dayCounts.get(key) ?? 0 })
    }

    return NextResponse.json({
      total: rows.length, completed: completed.length, cancelled, noShow, open, uniquePatients,
      byType, avgWaitMinutes, avgConsultMinutes, rating, monthly, daily,
    })
  } catch (e: unknown) {
    return Errors.internal(e instanceof Error ? e.message : String(e))
  }
}
