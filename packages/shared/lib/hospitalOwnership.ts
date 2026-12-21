// Who runs a facility. One axis, one vocabulary, shared by the Hospital app,
// the patient-facing apps and the web dashboard, and enforced by
// hospitals_ownership_check.
//
// The original set (private | federal | state | mission | ngo) came from
// 20260828000003 and left two real Nigerian cases with nowhere to go: the clinic
// a company runs for its own staff (an oil terminal, a factory, a bank head
// office) and the one a school or university runs for students. Both were being
// forced into 'private', which is wrong in a way that matters -- a patient
// searching for care cannot walk into either of them.
//
// The categories follow the Federal Ministry of Health's Health Facility
// Registry, which splits public ownership by tier (federal / state / LGA, plus
// military and paramilitary) and private ownership by kind (for-profit,
// faith-based, NGO, organisation). Keeping to that vocabulary means Queue's
// records line up with the national register rather than inventing a parallel
// scheme nobody else uses.
export interface OwnershipOption {
  value: string
  label: string
  /** Shown under the label where the category is easy to misread. */
  hint?: string
  /** Government tiers are grouped so the list reads as one choice, not nine. */
  group: 'Government' | 'Private' | 'Non-profit'
  /**
   * Whether to offer the optional owner/proprietor contact block. A government
   * facility has no proprietor to name, and asking implies otherwise.
   */
  asksOwner?: boolean
}

export const OWNERSHIP_OPTIONS: OwnershipOption[] = [
  { value: 'private',  label: 'Private',            hint: 'Privately owned, for profit', group: 'Private', asksOwner: true },
  { value: 'company',  label: 'Company / workplace', hint: 'Run by an employer for its staff — a plant, rig, bank or office', group: 'Private', asksOwner: true },
  { value: 'school',   label: 'School / university', hint: 'Run by an institution for its students and staff', group: 'Private', asksOwner: true },
  { value: 'federal',  label: 'Federal government',  group: 'Government' },
  { value: 'state',    label: 'State government',    group: 'Government' },
  { value: 'lga',      label: 'Local government',    group: 'Government' },
  { value: 'military', label: 'Military / police',   hint: 'Armed forces or paramilitary facility', group: 'Government' },
  { value: 'mission',  label: 'Faith-based',         hint: 'Mission or religious body', group: 'Non-profit', asksOwner: true },
  { value: 'ngo',      label: 'NGO / charity',       group: 'Non-profit', asksOwner: true },
]

export const OWNERSHIP_VALUES = OWNERSHIP_OPTIONS.map(o => o.value)

export const OWNERSHIP_GROUPS: OwnershipOption['group'][] = ['Private', 'Government', 'Non-profit']

export function ownershipOption(value: string | null | undefined): OwnershipOption | undefined {
  return OWNERSHIP_OPTIONS.find(o => o.value === value)
}

export function ownershipLabel(value: string | null | undefined): string | null {
  return ownershipOption(value)?.label ?? null
}

/**
 * Whether the optional proprietor block is worth showing for this category.
 * Unknown or unset values get `false`: better to ask nothing than to ask a
 * government hospital who owns it.
 */
export function asksOwnerContact(value: string | null | undefined): boolean {
  return ownershipOption(value)?.asksOwner === true
}

/** The complaint to show, or null. Ownership itself is required; the owner is not. */
export function ownershipProblem(value: string | null | undefined): string | null {
  if (!value) return 'Select who runs this facility.'
  if (!OWNERSHIP_VALUES.includes(value)) return 'Select who runs this facility.'
  return null
}
