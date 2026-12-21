import { getHospitalContext } from '@/lib/getHospitalContext'
import { createAdminClient } from '@/lib/supabase/admin'
import { saveAppointmentNotes } from '../actions'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, AlertTriangle, ArrowUpRight } from 'lucide-react'
import { VideoCallPanel } from '@/components/video/VideoCallPanel'
import { SubmitNotesButton } from '../SubmitNotesButton'
import { ReferPatientModal } from '../ReferPatientModal'

const STATUS_OPTS = ['in_progress', 'completed', 'no_show']

export default async function AppointmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { adminRecord } = await getHospitalContext()

  if (adminRecord.role !== 'doctor' && adminRecord.role !== 'admin' && adminRecord.role !== 'owner') redirect('/dashboard')

  const db = createAdminClient()
  // users(...) below is explicitly disambiguated to appointments_patient_id_fkey:
  // appointments has a second FK to users (booked_by_staff_id, added directly to
  // prod outside tracked migrations -- Queue-Database-Schema.md still says that column
  // FKs to clinic_admins). A bare `users(...)` embed made PostgREST reject this whole
  // query with "more than one relationship was found" once that second FK existed.
  //
  // referred_by is aliased (rather than a bare `doctors!...` embed like the treating
  // doctor below) because there are now two FKs to doctors on this table -- an unaliased
  // second embed would collide with the first under the same `doctors` JSON key.
  const { data: appt } = await db
    .from('appointments')
    .select(`
      *, users!appointments_patient_id_fkey(full_name, phone, email, date_of_birth, gender, blood_group, address),
      doctors!appointments_doctor_id_fkey(full_name, title), hospitals!appointments_hospital_id_fkey(name),
      referred_by:doctors!appointments_referred_by_doctor_id_fkey(full_name, title),
      referring_hospital:hospitals!appointments_referring_hospital_id_fkey(name),
      referring_clinic:hospital_clinics!appointments_referring_clinic_id_fkey(name)
    `)
    .eq('id', id)
    .eq('hospital_id', adminRecord.hospital_id)
    .single()

  if (!appt) redirect('/dashboard/specialist')

  const patient = Array.isArray(appt.users) ? appt.users[0] : appt.users
  const doctor  = Array.isArray(appt.doctors) ? appt.doctors[0] : appt.doctors
  const referredBy = (Array.isArray(appt.referred_by) ? appt.referred_by[0] : appt.referred_by) as { full_name: string; title: string | null } | null
  const referringHospital = (Array.isArray(appt.referring_hospital) ? appt.referring_hospital[0] : appt.referring_hospital) as { name: string } | null
  const referringClinic = (Array.isArray(appt.referring_clinic) ? appt.referring_clinic[0] : appt.referring_clinic) as { name: string } | null
  const patientName = patient?.full_name ?? appt.walkin_patient_name ?? 'Walk-in Patient'

  const age = patient?.date_of_birth
    ? Math.floor((Date.now() - new Date(patient.date_of_birth).getTime()) / (365.25 * 24 * 3600 * 1000))
    : null
  const isEmergency = appt.urgency === 'emergency'

  return (
    <div className="flex-1 p-6 max-w-3xl mx-auto w-full">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/dashboard/specialist" className="text-[var(--text-faint)] hover:text-[var(--foreground)] transition-colors text-sm inline-flex items-center gap-1"><ArrowLeft size={14} /> Schedule</Link>
        <span className="text-[var(--text-faint)]">/</span>
        <span className="text-sm font-mono text-[var(--text-muted)]">{appt.booking_ref}</span>
      </div>

      {referredBy && (
        <div className="bg-[var(--info-bg)] border border-[var(--info-border)] rounded-2xl p-4 mb-6 flex items-start gap-3">
          <ArrowUpRight size={22} className="text-[var(--info)] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-[var(--info)] text-sm">
              Referred by {[referredBy.title, referredBy.full_name].filter(Boolean).join(' ')}
              {referringClinic?.name ? ` · ${referringClinic.name}` : ''}
              {referringHospital?.name ? ` · ${referringHospital.name}` : ''}
            </div>
            {appt.referral_reason && (
              <div className="text-xs text-[var(--text-muted)] mt-1">{appt.referral_reason}</div>
            )}
          </div>
        </div>
      )}

      {isEmergency && (
        <div className="bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-2xl p-4 mb-6 flex items-center gap-3">
          <AlertTriangle size={28} className="text-[var(--danger)] shrink-0" />
          <div>
            <div className="font-bold text-[var(--danger)]">Emergency case</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">Flagged for priority — treat and update status as soon as possible.</div>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-5 gap-4">
        {/* Patient Info */}
        <div className="md:col-span-2 flex flex-col gap-3">
          <div className={`rounded-2xl p-4 border ${isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)]' : 'bg-[var(--card)] border-[var(--border)]'}`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-sm text-[var(--text-muted)] uppercase tracking-wide">Patient</h2>
              {isEmergency && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger)] inline-flex items-center gap-1">
                  <AlertTriangle size={10} /> EMERGENCY
                </span>
              )}
            </div>
            <div className={`w-12 h-12 rounded-xl border flex items-center justify-center text-lg font-bold mb-3 ${
              isEmergency ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]' : 'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]'
            }`}>
              {patient?.full_name?.split(' ').map((w: string) => w[0]).join('').slice(0, 2) ?? '?'}
            </div>
            <div className="font-bold text-base">{patientName}</div>
            {age && <div className="text-sm text-[var(--text-muted)] mt-0.5">{age} yrs · {patient?.gender ?? '—'}</div>}
            <div className="mt-3 flex flex-col gap-1.5 text-xs text-[var(--text-muted)]">
              {patient?.phone && <div className="flex items-center gap-1.5"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81 19.79 19.79 0 01.01 1.18a2 2 0 012-2.18h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 6.91a16 16 0 006.18 6.18l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 14z"/></svg>{patient.phone}</div>}
              {patient?.email && <div className="flex items-center gap-1.5"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>{patient.email}</div>}
              {patient?.blood_group && <div className="flex items-center gap-1.5"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L6 8a6 6 0 009 8 6 6 0 009-8l-6-6z"/></svg>{patient.blood_group}</div>}
              {patient?.address && <div className="flex items-center gap-1.5"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>{patient.address}</div>}
            </div>
            <div className="mt-3">
              <ReferPatientModal
                appointmentId={appt.id}
                patientName={patientName}
                ownHospitalId={adminRecord.hospital_id}
                isInProgress={appt.status === 'in_progress'}
              />
            </div>
          </div>

          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
            <h2 className="font-bold text-sm mb-3 text-[var(--text-muted)] uppercase tracking-wide">Appointment</h2>
            <div className="flex flex-col gap-1.5 text-sm">
              {[
                { label: 'Date',   value: appt.appointment_date },
                { label: 'Time',   value: appt.start_time?.slice(0, 5) },
                { label: 'Type',   value: appt.type === 'virtual' ? 'Virtual' : 'In-person' },
                { label: 'Status', value: (appt.status ?? '').split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || '—' },
                { label: 'Doctor', value: [doctor?.title, doctor?.full_name].filter(Boolean).join(' ') || '—' },
              ].map(r => (
                <div key={r.label} className="flex justify-between py-1 border-b border-[var(--border)]">
                  <span className="text-[var(--text-faint)]">{r.label}</span>
                  <span className="capitalize font-medium">{r.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Notes Form */}
        <div className="md:col-span-3 flex flex-col gap-4">

          {/* Virtual call panel — shown only for virtual appointments */}
          {appt.type === 'virtual' && (
            <VideoCallPanel
              appointmentId={appt.id}
              patientName={patientName}
            />
          )}

          <form action={saveAppointmentNotes} className="flex flex-col gap-4">
            <input type="hidden" name="appointment_id" value={appt.id} />

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <h2 className="font-bold mb-4">Clinical Notes</h2>

              <div className="flex flex-col gap-4">
                <div>
                  <label className="text-xs text-[var(--text-muted)] mb-1.5 block">Diagnosis</label>
                  <input
                    name="diagnosis"
                    defaultValue={appt.diagnosis ?? ''}
                    placeholder="Primary diagnosis..."
                    className="w-full bg-[var(--background)] border border-[var(--border-med)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--success-border)]"
                  />
                </div>

                <div>
                  <label className="text-xs text-[var(--text-muted)] mb-1.5 block">Doctor Notes</label>
                  <textarea
                    name="doctor_notes"
                    defaultValue={appt.doctor_notes ?? ''}
                    rows={5}
                    placeholder="Clinical observations, treatment plan, follow-up instructions..."
                    className="w-full bg-[var(--background)] border border-[var(--border-med)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--success-border)] resize-none"
                  />
                </div>

                <div>
                  <label className="text-xs text-[var(--text-muted)] mb-1.5 block">Prescription URL</label>
                  <input
                    name="prescription_url"
                    defaultValue={appt.prescription_url ?? ''}
                    placeholder="https://... (link to prescription file)"
                    className="w-full bg-[var(--background)] border border-[var(--border-med)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--success-border)]"
                  />
                </div>

                <div>
                  <label className="text-xs text-[var(--text-muted)] mb-1.5 block">Update Status</label>
                  <select
                    name="status"
                    defaultValue={appt.status}
                    className="w-full bg-[var(--background)] border border-[var(--border-med)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--success-border)]">
                    <option value="">— Keep current ({appt.status.replace(/_/g, ' ')}) —</option>
                    {STATUS_OPTS.filter(s => s !== appt.status).map(s => (
                      <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <SubmitNotesButton />
          </form>
        </div>   {/* end md:col-span-3 */}
      </div>
    </div>
  )
}
