/**
 * What an appointment reminder actually says.
 *
 * Kept out of the sweep route so the wording can be read, reviewed and tested
 * without a cron secret and a database.
 *
 * Three principles, each of which is a thing the first draft got wrong:
 *
 *  1. The reminder always names what the patient has to DO, which on the day is
 *     "arrive between X and Y" and two days out is "tell us whether you are
 *     coming". A reminder that only restates the date is one the patient has no
 *     reason to open.
 *
 *  2. It asks for an answer only while an answer is still useful, and never
 *     twice over. Somebody who already said they are coming gets a reminder that
 *     treats them as expected, not one that asks again.
 *
 *  3. It states the arrival WINDOW where there is one. Printing a single instant
 *     is what fills a waiting room at 09:00 for a clinic that runs until 11.
 */

export type ReminderKind = 't_minus_2' | 't_minus_1' | 'day_of'

export interface ReminderInput {
  kind: ReminderKind
  appt_date: string
  start_time: string | null
  end_time: string | null
  hospital_name: string | null
  already_answered: boolean
}

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null)

/** "between 09:00 and 09:30", "at 09:00", or null when the booking has no time. */
export function windowPhrase(start: string | null, end: string | null): string | null {
  const s = hhmm(start)
  if (!s) return null
  const e = hhmm(end)
  // Only a genuine window, not a zero-length one: a slot whose end equals its
  // start would otherwise print "between 09:00 and 09:00".
  return e && e !== s ? `between ${s} and ${e}` : `at ${s}`
}

function dayPhrase(kind: ReminderKind, date: string): string {
  if (kind === 'day_of') return 'today'
  if (kind === 't_minus_1') return 'tomorrow'
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-NG', {
    weekday: 'long', day: 'numeric', month: 'long',
  })
}

export function reminderCopy(r: ReminderInput): { title: string; body: string } {
  const when = dayPhrase(r.kind, r.appt_date)
  const at = windowPhrase(r.start_time, r.end_time)
  const where = r.hospital_name ? ` at ${r.hospital_name}` : ''

  // On the day: arrival instructions, and nothing about confirming. By now the
  // only thing that matters is whether they walk in.
  if (r.kind === 'day_of') {
    return {
      title: 'Your appointment is today',
      // "Arrive" rather than "your appointment is at": the time on a Nigerian
      // outpatient booking is when the window opens, not when they are seen,
      // and saying it the other way is what produces a queue of people who all
      // believe they were late.
      body: at
        ? `Please arrive ${at}${where}. Bring any test results or referral letter you have.`
        : `Please come in${where} today. Bring any test results or referral letter you have.`,
    }
  }

  const head = r.kind === 't_minus_1' ? 'Your appointment is tomorrow' : 'Your appointment is in two days'

  if (r.already_answered) {
    return {
      title: head,
      body: at
        ? `${capitalise(when)}, arrive ${at}${where}. We have you down as coming.`
        : `${capitalise(when)}${where}. We have you down as coming.`,
    }
  }

  return {
    title: head,
    // The ask is one tap, and the alternative to it is named -- somebody who
    // cannot make it needs to be told that saying so is an option, or the
    // default behaviour is silence followed by a no-show.
    body: at
      ? `${capitalise(when)}, arrive ${at}${where}. Open the app to confirm you are coming, or ask to move it.`
      : `${capitalise(when)}${where}. Open the app to confirm you are coming, or ask to move it.`,
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
