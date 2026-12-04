/**
 * The patient answering an appointment reminder.
 *
 * Three answers, and the distinction between the second and third is the point:
 *
 *   attending      -- I'll be there. The clinic can plan on it.
 *   reschedule     -- I want this moved. The clinic hears from them, the slot
 *                     is not yet released, and the patient keeps what they paid.
 *   not_attending  -- I'm not coming. Honest, and the clinic can offer the slot
 *                     to somebody else.
 *
 * "reschedule" does not itself move anything: moving a booking goes through the
 * existing reschedule flow, which has to re-pick a slot and re-check the
 * clinic's rules. This is the patient raising their hand, which is what stops
 * the alternative -- a silent no-show the clinic finds out about at 09:30.
 *
 * The reason is optional. A required reason produces a field full of "." and
 * teaches the clinic to ignore it; an optional one that somebody troubled to
 * fill in is worth reading.
 */
import { supabase } from './supabase'

export type AttendanceIntent = 'attending' | 'reschedule' | 'not_attending'

export const INTENT_COPY: Record<AttendanceIntent, { label: string; short: string; detail: string }> = {
  attending: {
    label: "I'll be there",
    short: 'Coming',
    detail: 'The clinic will expect you.',
  },
  reschedule: {
    label: 'I need to move it',
    short: 'Wants to move it',
    detail: 'The clinic will contact you about a new time. You keep what you have paid.',
  },
  not_attending: {
    label: "I can't come",
    short: 'Not coming',
    detail: 'Your slot is offered to someone else. Cancelling may affect a refund.',
  },
}

export interface IntentRecord {
  id: string
  appointment_id: string
  intent: AttendanceIntent
  reason: string | null
  created_at: string
}

/**
 * Record the answer.
 *
 * Written straight to the table rather than through an API route: the RLS
 * policy already expresses the whole rule -- the caller's own upcoming,
 * non-terminal appointment -- and a trigger stamps who answered and copies the
 * latest answer onto the appointment for the front desk. There is nothing left
 * for a server route to decide.
 */
export async function recordIntent(
  appointmentId: string,
  intent: AttendanceIntent,
  reason?: string | null,
): Promise<string | null> {
  const { error } = await supabase.from('appointment_responses').insert({
    appointment_id: appointmentId,
    intent,
    reason: reason?.trim()?.slice(0, 500) || null,
  } as never)

  if (!error) return null
  // The policy refuses an appointment that is in the past or already closed.
  // Said in the patient's terms rather than as a policy violation.
  if (error.code === '42501') return 'This appointment can no longer be answered.'
  return error.message
}

/** The answers given for one appointment, newest first, for the clinic's view. */
export async function intentHistory(appointmentId: string): Promise<IntentRecord[]> {
  const { data } = await supabase
    .from('appointment_responses')
    .select('id, appointment_id, intent, reason, created_at')
    .eq('appointment_id', appointmentId)
    .order('created_at', { ascending: false })
  return (data ?? []) as unknown as IntentRecord[]
}

/**
 * How the clinic's list should label an appointment's standing.
 *
 * Null is "not answered", which is NOT "not coming" and must never be shown as
 * it: most patients will never answer, and a day list that marks them all as
 * absent is a day list nobody trusts.
 */
export function intentPill(intent: AttendanceIntent | null | undefined): {
  label: string
  tone: 'emerald' | 'amber' | 'rose' | 'neutral'
} {
  if (intent === 'attending') return { label: 'Confirmed coming', tone: 'emerald' }
  if (intent === 'reschedule') return { label: 'Wants to move it', tone: 'amber' }
  if (intent === 'not_attending') return { label: 'Not coming', tone: 'rose' }
  return { label: 'No answer yet', tone: 'neutral' }
}
