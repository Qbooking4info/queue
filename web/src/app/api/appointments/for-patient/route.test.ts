import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const requireRoleMock = vi.fn()
vi.mock('@/lib/supabase/auth-server', () => ({
  requireRole: (...args: unknown[]) => requireRoleMock(...args),
}))

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(() => Promise.resolve(true)),
}))

const notifyPatientMock = vi.fn()
vi.mock('@/lib/notify-patient', () => ({
  // The args are passed as one array so the spy needs no parameter type of its
  // own: a typed rest parameter here trips TS2556 under the repo's tsconfig.
  notifyPatient: (...args: unknown[]) => {
    notifyPatientMock(args)
    return Promise.resolve('notif-1')
  },
}))

type Resp = { data: unknown; error?: unknown; count?: number }

/**
 * `users` is special: this route looks a Patient ID up more than once (the
 * typed form, then the dash-repaired form), so its response is a queue rather
 * than one value. Everything else answers the same way every time.
 */
function mockDb(responses: Record<string, Resp>, userQueue?: Resp[]) {
  const queue = [...(userQueue ?? [])]
  const inserted: Record<string, unknown>[] = []
  const db = {
    inserted,
    from: vi.fn((table: string) => {
      const fallback = responses[table] ?? { data: null, error: null, count: 0 }
      const response = table === 'users' && queue.length ? queue.shift()! : fallback
      const builder: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'limit', 'order', 'update', 'neq', 'gte', 'lt']) {
        builder[m] = vi.fn(() => builder)
      }
      builder.insert = vi.fn((row: Record<string, unknown>) => {
        inserted.push(row)
        return builder
      })
      builder.single = vi.fn(() => Promise.resolve(response))
      builder.maybeSingle = vi.fn(() => Promise.resolve(response))
      // Count queries are awaited without a terminal method.
      builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(response).then(resolve)
      return builder
    }),
  }
  return db
}

const dbMock = { current: mockDb({}) }
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => dbMock.current,
}))

const { GET, POST } = await import('./route')

const PATIENT = {
  id: 'patient-1',
  full_name: 'Chinedu Okafor',
  phone: '+2348012345678',
  email: 'c@example.com',
  // The six-character code the patient app labels "Patient ID" -- the one a
  // patient actually reads out. `patient_number` is the hospital's own record
  // number and a different thing; both are accepted.
  patient_code: 'K7M2PQ',
  patient_number: 'QUE-00123',
}

function req(method: string, body?: unknown, qs = '') {
  return new NextRequest(`http://localhost/api/appointments/for-patient${qs}`, {
    method,
    ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
  })
}

const FRONT_DESK = { caller: { authId: 'a1', role: 'front_desk', hospitalId: 'hosp-1' } }
const DOCTOR = { caller: { authId: 'a2', role: 'doctor', hospitalId: 'hosp-1', doctorId: 'doc-1' } }

const tomorrow = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

beforeEach(() => {
  requireRoleMock.mockReset()
  notifyPatientMock.mockClear()
  dbMock.current = mockDb({})
})

describe('GET /api/appointments/for-patient', () => {
  it('finds a patient by the six-character Patient ID from their app', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = mockDb({ appointments: { data: null, count: 3 } }, [{ data: PATIENT }])

    const res = await GET(req('GET', undefined, '?code=K7M2PQ'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.found).toBe(true)
    expect(body.knownHere).toBe(true)
    expect(body.matchedOn).toBe('patient_code')
    expect(body.patient.fullName).toBe('Chinedu Okafor')
    expect(body.patient.patientCode).toBe('K7M2PQ')
    expect(body.patient.phone).toBe('+2348012345678')
  })

  it('also finds a patient by the hospital record number off a paper file', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // Nine characters, so it is not tried as a patient_code at all -- the first
    // users query is the patient_number one.
    dbMock.current = mockDb({ appointments: { data: null, count: 2 } }, [{ data: PATIENT }])

    const res = await GET(req('GET', undefined, '?code=QUE-00123'))
    const body = await res.json()

    expect(body.found).toBe(true)
    expect(body.matchedOn).toBe('patient_number')
  })

  it('does not treat a six-character code as a record number', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // patient_code misses, then both patient_number candidates miss.
    dbMock.current = mockDb({}, [{ data: null }, { data: null }, { data: null }])

    const res = await GET(req('GET', undefined, '?code=ZZZZZZ'))
    expect((await res.json()).found).toBe(false)
  })

  it('withholds the phone number for a patient with no visit to this hospital', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // count 0 -- no prior appointment here.
    dbMock.current = mockDb({ appointments: { data: null, count: 0 } }, [{ data: PATIENT }])

    const res = await GET(req('GET', undefined, '?code=QUE-00123'))
    const body = await res.json()

    expect(body.found).toBe(true)
    expect(body.knownHere).toBe(false)
    // The name is given so the desk can confirm the code; nothing else is.
    expect(body.patient.fullName).toBe('Chinedu Okafor')
    expect(body.patient.phone).toBeNull()
    expect(body.patient.email).toBeUndefined()
  })

  it('repairs a record number typed without its dash', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // First lookup (QUE00123 as typed) misses; the dash-repaired form hits.
    dbMock.current = mockDb(
      { appointments: { data: null, count: 1 } },
      [{ data: null }, { data: PATIENT }],
    )

    const res = await GET(req('GET', undefined, '?code=que00123'))
    const body = await res.json()

    expect(body.found).toBe(true)
    expect(body.patient.patientNumber).toBe('QUE-00123')
  })

  it('says nothing but "not found" for a code that matches nobody', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = mockDb({}, [{ data: null }, { data: null }])

    const res = await GET(req('GET', undefined, '?code=QUE-99999'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.found).toBe(false)
    expect(body.patient).toBeUndefined()
  })

  it('finds a patient by phone number', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = mockDb({ appointments: { data: null, count: 1 } }, [{ data: PATIENT }])

    const res = await GET(req('GET', undefined, '?q=08031234567'))
    const body = await res.json()

    expect(body.found).toBe(true)
    expect(body.matchedOn).toBe('phone')
  })

  it('finds the same patient however the number is written', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // The record holds +2348031234567; the desk types it with spaces and a 0.
    // The first candidate (as typed, digits only) misses, a later form hits.
    dbMock.current = mockDb(
      { appointments: { data: null, count: 1 } },
      [{ data: null }, { data: PATIENT }],
    )

    const res = await GET(req('GET', undefined, '?q=' + encodeURIComponent('0803 123 4567')))
    expect((await res.json()).found).toBe(true)
  })

  it('does not try a phone number as a Patient ID', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    // Every phone form misses. It must stop there rather than going on to try
    // the digits as a code, which could collide with somebody's record number.
    dbMock.current = mockDb({}, [
      { data: null }, { data: null }, { data: null }, { data: null }, { data: null },
      // A sixth response would only be reached by a code attempt. If the route
      // ever did that, this patient would be returned and the test would fail.
      { data: PATIENT },
    ])

    const res = await GET(req('GET', undefined, '?q=08031234567'))
    expect((await res.json()).found).toBe(false)
  })

  it('still looks up for a caller with no hospital, and reports nothing known', async () => {
    // A doctor's `doctors.hospital_id` is nullable, and a doctor booking their
    // own practice needs no hospital at all -- requiring one here would have
    // locked out exactly the caller this path was added for. The history check
    // is simply skipped, so no contact details are given out.
    requireRoleMock.mockResolvedValue({ caller: { authId: 'a2', role: 'doctor', doctorId: 'doc-1' } })
    dbMock.current = mockDb({}, [{ data: PATIENT }])

    const res = await GET(req('GET', undefined, '?code=K7M2PQ'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.found).toBe(true)
    expect(body.knownHere).toBe(false)
    expect(body.patient.phone).toBeNull()
  })
})

describe('POST /api/appointments/for-patient', () => {
  const okDb = () => mockDb({
    appointments: { data: { id: 'appt-1', booking_ref: 'STF-ABCD1234', appointment_date: tomorrow(), start_time: '09:00:00' }, count: 0 },
    hospital_subscriptions: { data: { status: 'active', subscription_plans: { max_monthly_bookings: null } } },
    doctors: { data: { hospital_id: 'hosp-1', clinic_id: null, is_active: true } },
    time_slots: { data: null },
    // The second `users` query: the caller's own row, for booked_by_staff_id
    // and -- on the doctor path -- for doctor_user_id. The queue below answers
    // the first (the patient lookup); this answers every one after it.
    users: { data: { id: 'staff-user-1' } },
  }, [{ data: PATIENT }])

  it('books a linked appointment on a future date and notifies the patient', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), reason: 'Follow-up visit' }))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.bookingRef).toBe('STF-ABCD1234')

    const row = dbMock.current.inserted[0]
    // The point of the whole route: a real patient_id, so it reaches their app.
    expect(row.patient_id).toBe('patient-1')
    expect(row.booking_mode).toBe('staff')
    // The hospital shape: hospital_id set, doctor_user_id absent.
    expect(row.hospital_id).toBe('hosp-1')
    expect(row.doctor_user_id).toBeUndefined()
    expect(row.type).toBe('in-person')
    expect(row.status).toBe('confirmed')
    // Never checked in -- that is the walk-in desk's job and issues a queue number.
    expect(row.checked_in_at).toBeUndefined()
    expect(notifyPatientMock).toHaveBeenCalledTimes(1)
  })

  it('refuses a booking with no reason', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow() }))
    expect(res.status).toBe(400)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it('joins the optional note onto the reason', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', {
      code: 'QUE-00123', date: tomorrow(),
      reason: 'Vaccination', note: 'Second dose of hepatitis B',
    }))
    expect(res.status).toBe(200)
    // One column, so every screen already showing a reason shows the whole
    // thing, and the preset still prefix-matches for counting.
    expect(dbMock.current.inserted[0].reason).toBe('Vaccination - Second dose of hepatitis B')
  })

  it('books with the reason alone when there is no note', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), reason: 'Drug pickup or refill' }))
    expect(dbMock.current.inserted[0].reason).toBe('Drug pickup or refill')
  })

  it('accepts a phone number in place of a Patient ID', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', {
      q: '08031234567', date: tomorrow(), reason: 'Lab result review',
    }))
    expect(res.status).toBe(200)
    expect(dbMock.current.inserted[0].patient_id).toBe('patient-1')
  })

  it('refuses a date in the past', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'QUE-00123', date: '2020-01-01', reason: 'Follow-up visit' }))
    expect(res.status).toBe(400)
  })

  it('refuses emergency urgency, which belongs to the walk-in desk', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), urgency: 'emergency', reason: 'Follow-up visit' }))
    expect(res.status).toBe(400)
  })

  it('refuses an unknown Patient ID rather than booking a free-text name', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = mockDb({
      hospital_subscriptions: { data: { status: 'active', subscription_plans: { max_monthly_bookings: null } } },
    }, [{ data: null }, { data: null }])

    const res = await POST(req('POST', { code: 'QUE-99999', date: tomorrow(), reason: 'Follow-up visit' }))
    expect(res.status).toBe(404)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it('forces a doctor to book against themselves', async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), doctorId: 'someone-else', reason: 'Follow-up visit' }))
    expect(res.status).toBe(403)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it("writes a doctor's booking in the direct shape, not the hospital one", async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'K7M2PQ', date: tomorrow(), reason: 'Follow-up consultation' }))
    expect(res.status).toBe(200)

    const row = dbMock.current.inserted[0]
    // appointments_booking_shape_check permits only two shapes; this is the
    // direct one -- hospital_id null, doctor_id null, doctor_user_id set.
    expect(row.hospital_id).toBeNull()
    expect(row.doctor_id).toBeNull()
    expect(row.clinic_id).toBeNull()
    expect(row.doctor_user_id).toBe('staff-user-1')
    expect(row.booking_mode).toBe('direct')
    // Defaults to a video consultation, which is the commoner of the two.
    expect(row.type).toBe('virtual')
  })

  it('lets a doctor book a home visit with an address', async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    dbMock.current = okDb()

    const res = await POST(req('POST', {
      code: 'K7M2PQ', date: tomorrow(), type: 'home_visit',
      homeVisitAddress: '12 Awolowo Road, Ikoyi, Lagos', reason: 'Follow-up consultation',
    }))
    expect(res.status).toBe(200)
    expect(dbMock.current.inserted[0].type).toBe('home_visit')
    expect(dbMock.current.inserted[0].home_visit_address).toBe('12 Awolowo Road, Ikoyi, Lagos')
  })

  it('refuses a home visit with no address', async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'K7M2PQ', date: tomorrow(), type: 'home_visit', reason: 'Follow-up consultation' }))
    expect(res.status).toBe(400)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it("refuses an in-person booking from a doctor -- that is the hospital's", async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    dbMock.current = okDb()

    const res = await POST(req('POST', { code: 'K7M2PQ', date: tomorrow(), type: 'in-person', reason: 'Follow-up consultation' }))
    expect(res.status).toBe(400)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it('refuses a home visit from the hospital side', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = okDb()

    const res = await POST(req('POST', {
      code: 'K7M2PQ', date: tomorrow(), type: 'home_visit',
      homeVisitAddress: '12 Awolowo Road, Ikoyi, Lagos', reason: 'Follow-up consultation',
    }))
    expect(res.status).toBe(400)
    expect(dbMock.current.inserted).toHaveLength(0)
  })

  it('does not charge a doctor-initiated direct booking against a hospital plan', async () => {
    requireRoleMock.mockResolvedValue(DOCTOR)
    // A plan that is already full. A hospital booking would be refused here; a
    // direct booking belongs to no hospital, so the cap does not apply.
    dbMock.current = mockDb({
      appointments: { data: { id: 'appt-1', booking_ref: 'DIR-ABCD1234', appointment_date: tomorrow(), start_time: '09:00:00' }, count: 9999 },
      hospital_subscriptions: { data: { status: 'active', subscription_plans: { max_monthly_bookings: 1 } } },
      users: { data: { id: 'staff-user-1' } },
    }, [{ data: PATIENT }])

    const res = await POST(req('POST', { code: 'K7M2PQ', date: tomorrow(), reason: 'Follow-up consultation' }))
    expect(res.status).toBe(200)
  })

  it('passes the duplicate-booking trigger message through unchanged', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    const message = 'Already booked (QUE-7F2A) at this hospital on 2026-12-14. Pick another day, or cancel that one first.'
    dbMock.current = mockDb({
      appointments: { data: null, error: { message }, count: 0 },
      hospital_subscriptions: { data: { status: 'active', subscription_plans: { max_monthly_bookings: null } } },
      time_slots: { data: null },
    }, [{ data: PATIENT }])

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), reason: 'Follow-up visit' }))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe(message)
  })

  it('blocks a hospital whose subscription is suspended', async () => {
    requireRoleMock.mockResolvedValue(FRONT_DESK)
    dbMock.current = mockDb({
      hospital_subscriptions: { data: { status: 'suspended', subscription_plans: null } },
    }, [{ data: PATIENT }])

    const res = await POST(req('POST', { code: 'QUE-00123', date: tomorrow(), reason: 'Follow-up visit' }))
    expect(res.status).toBe(403)
    expect(dbMock.current.inserted).toHaveLength(0)
  })
})
