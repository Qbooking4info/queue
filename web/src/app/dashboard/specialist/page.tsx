import { unstable_noStore as noStore } from 'next/cache'
import { getHospitalContext } from '@/lib/getHospitalContext'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Building2, Monitor, AlertTriangle } from 'lucide-react'
import { fmtLocalDate } from '@/lib/dashboard-utils'

const STATUS_COLOR: Record<string, string> = {
  confirmed:   'text-[var(--success)] bg-[var(--success-bg)] border-[var(--success-border)]',
  pending:     'text-[var(--warning)] bg-[var(--warning-bg)] border-[var(--warning-border)]',
  completed:   'text-[var(--text-faint)] bg-[var(--row-alt)] border-[var(--border-med)]',
  cancelled:   'text-[var(--danger)] bg-[var(--danger-bg)] border-[var(--danger-border)]',
  no_show:     'text-[var(--danger)] bg-[var(--danger-bg)] border-[var(--danger-border)]',
  checked_in:  'text-[var(--info)] bg-[var(--info-bg)] border-[var(--info-border)]',
  in_progress: 'text-[var(--info)] bg-[var(--info-bg)] border-[var(--info-border)]',
}

export default async function SpecialistPage() {
  noStore()
  const { db, profile, adminRecord } = await getHospitalContext()

  if (adminRecord.role !== 'doctor' && adminRecord.role !== 'admin' && adminRecord.role !== 'owner') redirect('/dashboard')

  const [{ data: doctor }, { data: hospital }] = await Promise.all([
    db.from('doctors')
      .select('id, full_name, title, specialties(name)')
      .eq('hospital_id', adminRecord.hospital_id)
      .eq('user_id', profile.id)
      .single(),
    db.from('hospitals')
      .select('name, city, state')
      .eq('id', adminRecord.hospital_id)
      .single(),
  ])

  const today = fmtLocalDate(new Date())

  const [{ data: todayApptsRaw }, { data: upcomingAppts }, { count: completedCount }] = await Promise.all([
    db.from('appointments')
      .select('id, booking_ref, start_time, type, status, urgency, walkin_patient_name, users!appointments_patient_id_fkey(full_name, phone, date_of_birth, gender)')
      .eq('hospital_id', adminRecord.hospital_id)
      .eq('doctor_id', doctor?.id ?? '')
      .eq('appointment_date', today)
      .in('status', ['pending', 'confirmed', 'checked_in', 'in_progress'])
      .order('start_time'),
    db.from('appointments')
      .select('id, booking_ref, appointment_date, start_time, type, status, urgency, walkin_patient_name, users!appointments_patient_id_fkey(full_name)')
      .eq('hospital_id', adminRecord.hospital_id)
      .eq('doctor_id', doctor?.id ?? '')
      .gt('appointment_date', today)
      .in('status', ['pending', 'confirmed'])
      .order('appointment_date')
      .order('start_time')
      .limit(5),
    db.from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('doctor_id', doctor?.id ?? '')
      .eq('status', 'completed'),
  ])

  // Emergency cases jump to the front of the doctor's own view of the day, same tiering
  // used on the front-desk queue — start_time order is preserved within each tier.
  const todayAppts = todayApptsRaw
    ? [...todayApptsRaw].sort((a, b) => (a.urgency === 'emergency' ? 0 : 1) - (b.urgency === 'emergency' ? 0 : 1))
    : todayApptsRaw

  const specialty = Array.isArray(doctor?.specialties) ? doctor?.specialties[0] : doctor?.specialties

  return (
    <div className="flex-1 p-6 max-w-4xl mx-auto w-full">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {doctor ? ([doctor.title, doctor.full_name].filter(Boolean).join(' ') || 'My Schedule') : 'My Schedule'}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {specialty?.name ?? 'Specialist'} · {new Date(today + 'T00:00:00').toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          {hospital && (
            <p className="text-xs text-[var(--text-faint)] mt-1 flex items-center gap-1">
              <Building2 size={11} /> {hospital.name}{hospital.city ? ` · ${hospital.city}` : ''}
            </p>
          )}
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl px-4 py-3 text-center">
          <div className="text-2xl font-bold text-[var(--success)]">{completedCount ?? 0}</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">Total Completed</div>
        </div>
      </div>

      {!doctor && (
        <div className="bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-2xl p-4 mb-6 text-sm text-[var(--warning)]">
          <span className="inline-flex items-center gap-1.5"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Your account is not linked to a doctor record. Ask your admin to link your profile to a doctor entry.</span>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        {/* Today's queue */}
        <div className="md:col-span-2">
          <h2 className="font-bold mb-3">Today&apos;s Queue ({todayAppts?.length ?? 0})</h2>
          {!todayAppts?.length ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center text-[var(--text-faint)]">
              <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{opacity:0.25,display:"block",margin:"0 auto 8px"}}><polyline points="20 6 9 17 4 12"/></svg>
              <div className="text-sm">No appointments scheduled for today</div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {todayAppts.map((a, idx) => {
                const patient = Array.isArray(a.users) ? a.users[0] : a.users
                const patientName = patient?.full_name ?? a.walkin_patient_name ?? 'Walk-in Patient'
                const statusClass = STATUS_COLOR[a.status] ?? 'text-[var(--text-muted)] bg-[var(--row-alt)] border-[var(--border-med)]'
                const isEmergency = a.urgency === 'emergency'
                return (
                  <Link key={a.id} href={`/dashboard/specialist/${a.id}`}
                    className={`rounded-2xl p-4 flex items-center gap-4 transition-all group border ${
                      isEmergency
                        ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)]'
                        : 'bg-[var(--card)] border-[var(--border)] hover:border-[var(--success-border)] hover:bg-[var(--success-bg)]'
                    }`}>
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0 ${
                      isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]' : 'bg-[var(--row-alt)] border-[var(--border)] text-[var(--text-muted)]'
                    }`}>
                      {idx + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <div className="font-semibold text-sm group-hover:text-[var(--success)] transition-colors">{patientName}</div>
                        {isEmergency && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger)] inline-flex items-center gap-1">
                            <AlertTriangle size={10} /> EMERGENCY
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        {a.start_time?.slice(0, 5)} ·{' '}
                        <span className="inline-flex items-center gap-1 align-middle">
                          {a.type === 'virtual' ? <><Monitor size={11} /> Virtual</> : <><Building2 size={11} /> In-person</>}
                        </span>
                        {patient?.gender ? ` · ${patient.gender}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full border capitalize ${statusClass}`}>
                        {a.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[var(--text-faint)] group-hover:text-[var(--success)] transition-colors">›</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        {/* Upcoming */}
        <div>
          <h2 className="font-bold mb-3">Upcoming</h2>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3">
            {!upcomingAppts?.length ? (
              <p className="text-sm text-[var(--text-faint)] text-center py-4">No upcoming appointments</p>
            ) : upcomingAppts.map(a => {
              const patient = Array.isArray(a.users) ? a.users[0] : a.users
              const patientName = patient?.full_name ?? a.walkin_patient_name ?? 'Walk-in Patient'
              const isEmergency = a.urgency === 'emergency'
              return (
                <Link key={a.id} href={`/dashboard/specialist/${a.id}`}
                  className={`flex items-center gap-3 p-2 rounded-xl transition-all group ${isEmergency ? 'bg-[var(--danger-bg)] hover:bg-[var(--danger-bg)]' : 'hover:bg-[var(--row-alt)]'}`}>
                  <div className={`w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${
                    isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]' : 'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]'
                  }`}>
                    {new Date(a.appointment_date + 'T00:00:00').getDate()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <div className="text-sm font-medium truncate group-hover:text-[var(--success)] transition-colors">{patientName}</div>
                      {isEmergency && <AlertTriangle size={10} className="text-[var(--danger)] shrink-0" />}
                    </div>
                    <div className="text-xs text-[var(--text-faint)]">{a.appointment_date} · {a.start_time?.slice(0, 5)}</div>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
