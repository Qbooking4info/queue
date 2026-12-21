// First / middle / last, the way a Nigerian hospital record is actually kept.
//
// Pure helpers only -- the <NameFields> input lives in components/q/NameFields.tsx
// and re-exports everything here, same split as bedSpace.ts and its prompt. Keeping
// them apart is what lets them be tested without mounting React Native.
//
// This replaced a single "Full name" box in all four registration flows. One box is
// not good enough here: staff search patients by surname, a card and a referral
// letter print "Surname, First", and "Chukwuemeka Adaeze Okonkwo" typed into one
// field cannot be split back apart afterwards without guessing -- plenty of Nigerian
// patients have two given names, and plenty have a surname that arrives first in
// everyday use.

export interface PersonName {
  first: string
  middle: string
  last: string
}

export const EMPTY_NAME: PersonName = { first: '', middle: '', last: '' }

/**
 * The single string the rest of the system still stores (users.full_name) and
 * every screen still displays. Order is given-name-first, which is what a
 * patient expects to see at the top of their own profile; the middle name drops
 * out cleanly when it was not given.
 */
export function composeName(n: PersonName): string {
  return [n.first, n.middle, n.last].map(p => p.trim()).filter(Boolean).join(' ')
}

/** The complaint to show, or null when the name is usable. */
export function nameProblem(n: PersonName): string | null {
  if (!n.first.trim()) return 'Enter your first name.'
  if (!n.last.trim())  return 'Enter your last name.'
  return null
}

/**
 * Splits an existing one-box name for editing. Deliberately simple and only used
 * where a stored full_name has to be shown back in these fields: first word is
 * the first name, last word the surname, anything between is the middle name.
 */
export function splitName(full: string | null | undefined): PersonName {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { ...EMPTY_NAME }
  if (parts.length === 1) return { first: parts[0], middle: '', last: '' }
  return { first: parts[0], middle: parts.slice(1, -1).join(' '), last: parts[parts.length - 1] }
}
