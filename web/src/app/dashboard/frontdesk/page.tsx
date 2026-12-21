import { getHospitalContext } from '@/lib/getHospitalContext'
import { redirect } from 'next/navigation'
import { PartyPopper, Monitor, Building2, Phone, AlertTriangle } from 'lucide-react'
import { FrontDeskActions } from './FrontDeskActions'
import { AutoRefresh } from './AutoRefresh'
import { BedSpaceWidget } from '@/components/dashboard/BedSpaceWidget'
import { BedSpaceReminder } from '@/components/dashboard/BedSpaceReminder'
import { fmtLocalDate } from '@/lib/dashboard-utils'

export const dynamic = 'force-dynamic'

const STATUS_COLOR: Record<string, string> = {
  pending:     'text-[var(--warning)] bg-[var(--warning-bg)] border-[var(--warning-border)]',
  confirmed:   'text-[var(--success)] bg-[var(--success-bg)] border-[var(--success-border)]',
  checked_in:  'text-[var(--info)] bg-[var(--info-bg)] border-[var(--info-border)]',
  in_progress: 'text-[var(--info)] bg-[var(--info-bg)] border-[var(--info-border)]',
  completed:   'text-[var(--text-faint)] bg-[var(--row-alt)] border-[var(--border-med)]',
  cancelled:   'text-[var(--danger)] bg-[var(--danger-bg)] border-[var(--danger-border)]',
  no_show:     'text-[var(--danger)] bg-[var(--danger-bg)] border-[var(--danger-border)]',
}

const STATUS_LABEL: Record<string, string> = {
  pending:     'Pending',
  confirmed:   'Confirmed',
  checked_in:  'Checked In',
  in_progress: 'In Progress',
  completed:   'Completed',
  cancelled:   'Cancelled',
  no_show:     'No Show',
}
function statusLabel(s: string): string {
  return STATUS_LABEL[s] ?? s.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

const QUEUE_STATUSES = ['pending', 'confirmed', 'checked_in', 'in_progress']

export default async function FrontDeskPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, adminRecord } = await getHospitalContext()
  const params = await searchParams

  if (adminRecord.role !== 'front_desk' && adminRecord.role !== 'admin' && adminRecord.role !== 'owner') redirect('/dashboard')

  const today = fmtLocalDate(new Date())
  const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
  const selectedDate = (params.date && isValidDate(params.date)) ? params.date : today

  // Matches get_doctor_queue's own convention: a booking dated for another day that
  // physically checked in on selectedDate belongs on that day's list too, not just
  // whatever day it was originally booked for.
  const dateFilter = `appointment_date.eq.${selectedDate},check_in_date.eq.${selectedDate}`

  const [{ data: appointmentsRaw }, { count: pending }, { count: checkedIn }, { data: hospital }] = await Promise.all([
    // referred_by is aliased -- a bare second `doctors!...` embed would collide with the
    // treating doctor's embed under the same `doctors` JSON key.
    db.from('appointments')
      .select(`
        id, booking_ref, start_time, type, status, approval_status, queue_position, urgency,
        walkin_patient_name, walkin_patient_phone, booking_mode, referral_reason,
        users!appointments_patient_id_fkey(full_name, phone), doctors!appointments_doctor_id_fkey(full_name, title),
        referred_by:doctors!appointments_referred_by_doctor_id_fkey(full_name, title),
        referring_hospital:hospitals!appointments_referring_hospital_id_fkey(name),
        referring_clinic:hospital_clinics!appointments_referring_clinic_id_fkey(name)
      `)
      .eq('hospital_id', adminRecord.hospital_id)
      .or(dateFilter)
      .in('status', QUEUE_STATUSES)
      .order('queue_position', { ascending: true, nullsFirst: false })
      .order('start_time'),
    db.from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('hospital_id', adminRecord.hospital_id)
      .eq('appointment_date', selectedDate)
      .eq('status', 'pending'),
    db.from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('hospital_id', adminRecord.hospital_id)
      .or(dateFilter)
      .eq('status', 'checked_in'),
    db.from('hospitals')
      .select('clinic_model, emergency_hours, bed_space_status, bed_space_updated_at, beds_free, beds_total, bed_space_reminder_minutes')
      .eq('id', adminRecord.hospital_id)
      .single(),
  ])

  // Multi-clinic hospitals designate one clinic as their Emergency Department (same
  // is_emergency flag used throughout booking); single-clinic hospitals use their own
  // emergency_hours flag instead, since there's no separate clinic to check.
  let emergencyCapable = (hospital as any)?.emergency_hours === true
  if ((hospital as any)?.clinic_model === 'multi') {
    const { count: erClinicCount } = await db.from('hospital_clinics')
      .select('id', { count: 'exact', head: true })
      .eq('hospital_id', adminRecord.hospital_id).eq('is_emergency', true)
    emergencyCapable = (erClinicCount ?? 0) > 0
  }

  // Emergency walk-ins sort to the top of the front-desk queue, mirroring the doctor
  // queue's own tiering — start_time/queue_position order is preserved within each tier.
  const appointments = appointmentsRaw
    ? [...appointmentsRaw].sort((a, b) => (a.urgency === 'emergency' ? 0 : 1) - (b.urgency === 'emergency' ? 0 : 1))
    : appointmentsRaw

  return (
    <div className="flex-1 p-6 max-w-4xl mx-auto w-full">
      <AutoRefresh hospitalId={adminRecord.hospital_id} />
      {emergencyCapable && (
        <>
          <BedSpaceWidget
            hospitalId={adminRecord.hospital_id}
            initialStatus={(hospital as any)?.bed_space_status ?? 'unknown'}
            initialUpdatedAt={(hospital as any)?.bed_space_updated_at ?? null}
            initialFree={(hospital as any)?.beds_free ?? null}
            initialTotal={(hospital as any)?.beds_total ?? null}
            initialReminderMinutes={(hospital as any)?.bed_space_reminder_minutes ?? undefined}
          />
          {/* Cannot be dismissed -- only answering clears it. See BedSpaceReminder. */}
          <BedSpaceReminder
            hospitalId={adminRecord.hospital_id}
            status={(hospital as any)?.bed_space_status ?? 'unknown'}
            updatedAt={(hospital as any)?.bed_space_updated_at ?? null}
            free={(hospital as any)?.beds_free ?? null}
            total={(hospital as any)?.beds_total ?? null}
            reminderMinutes={(hospital as any)?.bed_space_reminder_minutes ?? undefined}
          />
        </>
      )}
      <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Front Desk Queue</h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        {/* Date picker */}
        <form method="get" className="flex items-center gap-2">
          <input type="date" name="date" defaultValue={selectedDate}
            className="bg-[var(--card)] border border-[var(--border-med)] rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[var(--success-border)]" />
          <button type="submit" className="px-4 py-2 bg-[var(--success-bg)] border border-[var(--success-border)] text-[var(--success)] text-sm font-semibold rounded-xl hover:bg-[var(--success-bg)] transition-all">
            Go
          </button>
        </form>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        {[
          { label: 'Awaiting',    value: pending ?? 0,    color: 'text-[var(--warning)]' },
          { label: 'Checked In',  value: checkedIn ?? 0,  color: 'text-[var(--info)]'  },
          { label: 'In Queue',    value: appointments?.length ?? 0, color: 'text-[var(--success)]' },
        ].map(s => (
          <div key={s.label} className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 text-center">
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-[var(--text-muted)] mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Queue list */}
      {!appointments?.length ? (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-16 text-center text-[var(--text-faint)]">
          <PartyPopper size={36} className="mx-auto mb-3" />
          <div className="font-medium text-[var(--text-muted)]">Queue is clear for this date</div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {appointments.map((a, idx) => {
            const patient = Array.isArray(a.users)  ? a.users[0]  : a.users
            const doctor  = Array.isArray(a.doctors) ? a.doctors[0] : a.doctors
            const referredBy = Array.isArray((a as any).referred_by) ? (a as any).referred_by[0] : (a as any).referred_by
            const referringHospital = Array.isArray((a as any).referring_hospital) ? (a as any).referring_hospital[0] : (a as any).referring_hospital
            const referringClinic = Array.isArray((a as any).referring_clinic) ? (a as any).referring_clinic[0] : (a as any).referring_clinic
            const patientName  = patient?.full_name ?? a.walkin_patient_name ?? 'Walk-in Patient'
            const patientPhone = patient?.phone ?? a.walkin_patient_phone
            const statusClass = STATUS_COLOR[a.status] ?? 'text-[var(--text-muted)] bg-[var(--row-alt)] border-[var(--border-med)]'
            const isEmergency = a.urgency === 'emergency'
            return (
              <div key={a.id} className={`rounded-2xl p-4 border ${isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)]' : 'bg-[var(--card)] border-[var(--border)]'}`}>
                <div className="flex items-start gap-4">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center text-lg font-bold shrink-0 ${
                    isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]' : 'bg-[var(--row-alt)] border-[var(--border)] text-[var(--text-muted)]'
                  }`}>
                    {a.queue_position ?? idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2">
                          <div className="font-semibold">{patientName}</div>
                          {isEmergency && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger)] inline-flex items-center gap-1">
                              <AlertTriangle size={10} /> EMERGENCY
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                          {doctor?.title} {doctor?.full_name} · {a.start_time?.slice(0, 5)} ·{' '}
                          <span className="inline-flex items-center gap-1 align-middle">
                            {a.type === 'virtual' ? <><Monitor size={11} /> Virtual</> : <><Building2 size={11} /> In-person</>}
                          </span>
                        </div>
                        {patientPhone && (
                          <div className="text-xs text-[var(--text-faint)] mt-0.5 flex items-center gap-1"><Phone size={11} /> {patientPhone}</div>
                        )}
                        {referredBy && (
                          <div className="text-xs text-[var(--info)] mt-1">
                            Referred by {[referredBy.title, referredBy.full_name].filter(Boolean).join(' ')}
                            {referringClinic?.name ? ` · ${referringClinic.name}` : ''}
                            {referringHospital?.name ? ` · ${referringHospital.name}` : ''}
                            {(a as any).referral_reason ? ` — ${(a as any).referral_reason}` : ''}
                          </div>
                        )}
                      </div>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full border shrink-0 ${statusClass}`}>
                        {statusLabel(a.status)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <FrontDeskActions appointmentId={a.id} currentStatus={a.status} approvalStatus={(a as any).approval_status ?? null} bookingRef={a.booking_ref} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
