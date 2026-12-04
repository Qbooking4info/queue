/**
 * "Book for a patient" -- the hospital side of booking by Patient ID.
 *
 * Thin on purpose: the flow itself is shared with the doctor app
 * (packages/shared/components/booking/BookForPatientFlow). This screen's only
 * job is to supply the roster and the departments, and to respect a front desk
 * pinned to one clinic.
 */
import { useState, useEffect } from 'react'
import {
  BookForPatientFlow, type BookableDoctor, type BookableClinic,
} from '@queue/shared/components/booking/BookForPatientFlow'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { supabase } from '@queue/shared/lib/supabase'

interface Props { navigation: any }

export function BookForPatientScreen({ navigation }: Props) {
  const { staffProfile } = useAuth()
  const hospitalId = staffProfile?.hospitalId
  // A front desk attached to one clinic may only book into it, and the server
  // refuses anything else -- so the picker is not offered rather than offered
  // and then rejected.
  const lockedClinicId = staffProfile?.clinicId ?? null

  const [doctors, setDoctors] = useState<BookableDoctor[]>([])
  const [clinics, setClinics] = useState<BookableClinic[]>([])

  useEffect(() => {
    if (!hospitalId) return
    let cancelled = false
    ;(async () => {
      // Every active doctor, not just the ones on duty now: this books a date,
      // and who is at lunch today says nothing about a week from Thursday.
      const [docRes, clinicRes] = await Promise.all([
        supabase.from('doctors')
          .select('id, full_name, title, specialty:specialties!doctors_specialty_id_fkey(name)')
          .eq('hospital_id', hospitalId)
          .eq('is_active', true)
          .order('full_name'),
        supabase.from('hospital_clinics')
          .select('id, name')
          .eq('hospital_id', hospitalId)
          .order('name'),
      ])
      if (cancelled) return
      setDoctors((docRes.data ?? []).map((d: any) => ({
        id: d.id,
        full_name: d.full_name,
        title: d.title ?? null,
        specialty_name: d.specialty?.name ?? null,
      })))
      setClinics((clinicRes.data ?? []) as BookableClinic[])
    })()
    return () => { cancelled = true }
  }, [hospitalId])

  return (
    <BookForPatientFlow
      onBack={() => navigation.goBack()}
      doctors={doctors}
      clinics={clinics}
      lockedClinicId={lockedClinicId}
    />
  )
}
