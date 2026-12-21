import { supabase } from './supabase'

// Shared data layer for staff-facing mobile screens (frontdesk, specialist, admin/clinic
// dashboard) — mirrors the field selection and walk-in fallback rules used in
// web/src/lib/admin-api.ts so both platforms show the same numbers for the same hospital.

function safePatientName(name: string | null | undefined, fallback: string): string {
  if (!name) return fallback
  if (name.includes('@')) return fallback
  return name
}

export function fmtLocalDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export interface RangeStats {
  total: number
  completed: number
  cancelled: number
  pending: number
}

export async function getRangeStats(hospitalId: string, from: string, to: string, clinicId?: string | null): Promise<RangeStats> {
  const base = () => {
    let q = supabase.from('appointments').select('id', { count: 'exact', head: true })
      .eq('hospital_id', hospitalId).gte('appointment_date', from).lte('appointment_date', to)
    if (clinicId) q = q.eq('clinic_id', clinicId)
    return q
  }
  const [totalRes, completedRes, cancelledRes] = await Promise.all([
    base(),
    base().eq('status', 'completed'),
    base().eq('status', 'cancelled'),
  ])
  const total     = totalRes.count ?? 0
  const completed = completedRes.count ?? 0
  const cancelled = cancelledRes.count ?? 0
  return { total, completed, cancelled, pending: total - completed - cancelled }
}

export interface AdminAppointmentRow {
  id: string
  booking_ref: string
  appointment_date: string
  start_time: string
  status: string
  type: string
  queue_position: number | null
  patient_name: string
  doctor_name: string
  /** When they physically arrived. The front desk's "longest wait" is measured
   *  from this, not from the appointment time -- a patient who came early has
   *  been waiting since they came. */
  checked_in_at: string | null
  /** Who they are waiting for, so a per-doctor count needs no extra query. */
  doctor_id: string | null
}

export async function getTodayAppointments(hospitalId: string, clinicId?: string | null): Promise<AdminAppointmentRow[]> {
  const today = fmtLocalDate(new Date())
  let query = supabase
    .from('appointments')
    .select('id, booking_ref, appointment_date, start_time, status, type, queue_position, booking_mode, walkin_patient_name, checked_in_at, doctor_id, assigned_doctor_id, patient:users!appointments_patient_id_fkey(full_name), doctor:doctors!appointments_doctor_id_fkey(full_name), assigned_doctor:doctors!appointments_assigned_doctor_id_fkey(full_name)')
    .eq('hospital_id', hospitalId)
    .eq('appointment_date', today)
    .order('queue_position', { ascending: true, nullsFirst: false })
    .order('start_time')

  if (clinicId) query = query.eq('clinic_id', clinicId)

  const { data, error } = await query
  if (error || !data) return []
  return (data as any[]).map(a => {
    const isWalkin = a.booking_mode === 'walkin'
    return {
      id: a.id,
      booking_ref: a.booking_ref,
      appointment_date: a.appointment_date,
      start_time: (a.start_time ?? '').slice(0, 5),
      status: a.status,
      type: a.type,
      queue_position: a.queue_position ?? null,
      patient_name: isWalkin
        ? (a.walkin_patient_name ?? 'Walk-in Patient')
        : safePatientName(a.patient?.full_name, 'Unknown'),
      doctor_name: a.doctor?.full_name ?? a.assigned_doctor?.full_name ?? 'Unassigned',
      checked_in_at: a.checked_in_at ?? null,
      doctor_id: a.doctor_id ?? a.assigned_doctor_id ?? null,
    }
  })
}

export type DoctorAvailabilityStatus = 'on_duty' | 'on_break' | 'off_duty'

export interface AdminDoctorRow {
  id: string
  full_name: string
  title: string | null
  specialty_name: string | null
  availability_status: DoctorAvailabilityStatus
  /** doctors.avatar_url -- the copy readable by people outside the doctor's own account. */
  avatar_url: string | null
}

export async function getDoctorsOnDuty(hospitalId: string, clinicId?: string | null): Promise<AdminDoctorRow[]> {
  let query = supabase
    .from('doctors')
    .select('id, full_name, title, avatar_url, availability_status, specialty:specialties!doctors_specialty_id_fkey(name)')
    .eq('hospital_id', hospitalId)
    .order('full_name')

  if (clinicId) query = query.eq('clinic_id', clinicId)

  const { data, error } = await query
  if (error || !data) return []
  return (data as any[]).map(d => ({
    id: d.id,
    full_name: d.full_name,
    title: d.title ?? null,
    specialty_name: d.specialty?.name ?? null,
    availability_status: (d.availability_status ?? 'on_duty') as DoctorAvailabilityStatus,
    avatar_url: d.avatar_url ?? null,
  }))
}

// ── The caller's own hospital (staff apps) ───────────────────────────────────
// hospitals is only publicly readable once verified, so staff at a hospital that is
// still under review got nothing from a direct select (blank names, no Clinics menu).
// get_my_hospital() (20261013300003) returns the row to that hospital's own staff.
// Falls back to the direct read while the RPC isn't deployed yet.
export interface MyHospital { id: string; name: string; clinic_model: string | null }

export async function getMyHospital(hospitalId: string): Promise<MyHospital | null> {
  const { data, error } = await supabase.rpc('get_my_hospital', { p_hospital_id: hospitalId })
  if (!error) {
    const row = Array.isArray(data) ? data[0] : data
    return (row as MyHospital | undefined) ?? null
  }
  const { data: direct } = await supabase.from('hospitals').select('id, name, clinic_model').eq('id', hospitalId).maybeSingle()
  return (direct as MyHospital | null) ?? null
}
