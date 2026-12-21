import { describe, it, expect } from 'vitest'

import {
  ASSIGNMENT_SCOPES, normaliseAssignmentScope, mayActOnAssignment,
  MAX_CLIENTS_PER_CAREGIVER,
} from './caregiver-assignments'

/**
 * The caregiver assignment rules.
 *
 * Two safety properties, both of which a plausible implementation gets wrong:
 *
 *  1. The side that invited cannot accept its own invitation. Without that
 *     check the whole consent step is decorative — a caregiver could add a
 *     client by ID and immediately accept on their behalf.
 *  2. Only the client sets the scope. The wider scope lets somebody write into
 *     another person's medical record, and nobody can consent to that for them.
 */

describe('normaliseAssignmentScope — fails to watch-only', () => {
  it('keeps a valid scope', () => {
    for (const s of ASSIGNMENT_SCOPES) expect(normaliseAssignmentScope(s)).toBe(s)
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a typo', 'monitor_records'],
    ['an escalation attempt', 'admin'],
    ['a number', 1],
  ])('falls back to watch-only for %s', (_label, input) => {
    expect(normaliseAssignmentScope(input)).toBe('monitor')
  })

  it('never falls back to the writable scope', () => {
    for (const bad of [undefined, null, '', 'write', {}, []]) {
      expect(normaliseAssignmentScope(bad)).not.toBe('monitor_record')
    }
  })
})

describe('mayActOnAssignment — accepting', () => {
  it('lets the client accept what the caregiver proposed', () => {
    expect(mayActOnAssignment('accept', 'client', 'caregiver')).toEqual({ ok: true })
  })

  it('lets the caregiver accept what the client proposed', () => {
    expect(mayActOnAssignment('accept', 'caregiver', 'client')).toEqual({ ok: true })
  })

  it('REFUSES the inviter accepting their own invitation', () => {
    const a = mayActOnAssignment('accept', 'caregiver', 'caregiver')
    expect(a.ok).toBe(false)
    const b = mayActOnAssignment('accept', 'client', 'client')
    expect(b.ok).toBe(false)
  })

  it('applies the same rule to declining', () => {
    expect(mayActOnAssignment('decline', 'client', 'caregiver')).toEqual({ ok: true })
    expect(mayActOnAssignment('decline', 'caregiver', 'caregiver').ok).toBe(false)
  })
})

describe('mayActOnAssignment — ending', () => {
  it('is open to either side, whoever invited', () => {
    for (const side of ['caregiver', 'client'] as const) {
      for (const by of ['caregiver', 'client'] as const) {
        expect(mayActOnAssignment('end', side, by)).toEqual({ ok: true })
      }
    }
  })
})

describe('mayActOnAssignment — the scope', () => {
  it('is the client’s to set', () => {
    expect(mayActOnAssignment('scope', 'client', 'caregiver')).toEqual({ ok: true })
    expect(mayActOnAssignment('scope', 'client', 'client')).toEqual({ ok: true })
  })

  it('is REFUSED to the caregiver, whoever invited', () => {
    for (const by of ['caregiver', 'client'] as const) {
      const r = mayActOnAssignment('scope', 'caregiver', by)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toMatch(/Only the patient/)
    }
  })
})

describe('the roster ceiling', () => {
  it('exists and is a plausible caseload rather than unlimited', () => {
    expect(MAX_CLIENTS_PER_CAREGIVER).toBeGreaterThan(1)
    expect(MAX_CLIENTS_PER_CAREGIVER).toBeLessThanOrEqual(50)
  })
})
