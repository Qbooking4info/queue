import { describe, it, expect } from 'vitest'

import {
  SCOPES, RELATIONS, normaliseScope, normaliseRelation, widens, mayAct,
  DEFAULT_SHARE_DAYS, MAX_SHARE_DAYS, MAX_ACTIVE_SHARES,
} from './care-shares'

/**
 * The consent rules for a care-progress share.
 *
 * Every test here is about failing in the safe direction. The costly mistakes
 * are not crashes — they are a malformed request that quietly grants more than
 * it should, and a recipient who can widen their own access. Both are cheap to
 * get wrong and invisible once shipped, so both are pinned.
 */

describe('normaliseScope — unrecognised input fails CLOSED', () => {
  it('keeps a valid scope', () => {
    for (const s of SCOPES) expect(normaliseScope(s)).toBe(s)
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an empty string', ''],
    ['a typo', 'adherance'],
    ['a number', 7],
    ['an object', {}],
    ['a plausible-looking alias', 'everything'],
  ])('falls back to the narrowest scope for %s', (_label, input) => {
    expect(normaliseScope(input)).toBe('adherence')
  })

  it('never falls back to the widest scope', () => {
    // The fault this guards against: a stale app that omits the field, or a
    // client bug that sends garbage, turning into a full disclosure of
    // somebody's care plan because 'full' was the "most useful" default.
    for (const bad of [undefined, null, '', 'nonsense', 0, [], {}]) {
      expect(normaliseScope(bad)).not.toBe('full')
    }
  })
})

describe('normaliseRelation', () => {
  it('keeps a valid relation', () => {
    for (const r of RELATIONS) expect(normaliseRelation(r)).toBe(r)
  })

  it('returns null rather than guessing', () => {
    for (const bad of [undefined, null, 'physician', 42]) {
      expect(normaliseRelation(bad)).toBeNull()
    }
  })
})

describe('widens', () => {
  it('orders the scopes narrowest to widest', () => {
    expect(widens('adherence', 'adherence_readings')).toBe(true)
    expect(widens('adherence', 'full')).toBe(true)
    expect(widens('adherence_readings', 'full')).toBe(true)
  })

  it('does not call a narrowing a widening', () => {
    expect(widens('full', 'adherence')).toBe(false)
    expect(widens('full', 'adherence_readings')).toBe(false)
    expect(widens('adherence_readings', 'adherence')).toBe(false)
  })

  it('does not call an unchanged scope a widening', () => {
    for (const s of SCOPES) expect(widens(s, s)).toBe(false)
  })
})

describe('mayAct — who may do what', () => {
  describe('accepting', () => {
    it('is the recipient’s to do, because it is their consent to hold the data', () => {
      expect(mayAct('accept', 'recipient')).toEqual({ ok: true })
      expect(mayAct('decline', 'recipient')).toEqual({ ok: true })
    })

    it('is refused to the patient, so an invitation cannot be self-accepted', () => {
      expect(mayAct('accept', 'patient').ok).toBe(false)
      expect(mayAct('decline', 'patient').ok).toBe(false)
    })
  })

  describe('revoking', () => {
    it('is open to both sides, with no reason required', () => {
      expect(mayAct('revoke', 'patient')).toEqual({ ok: true })
      expect(mayAct('revoke', 'recipient')).toEqual({ ok: true })
    })
  })

  describe('renewing', () => {
    it('is the patient’s alone — a recipient must not extend their own window', () => {
      expect(mayAct('renew', 'patient')).toEqual({ ok: true })
      expect(mayAct('renew', 'recipient').ok).toBe(false)
    })
  })

  describe('changing the scope', () => {
    it('lets the patient widen it', () => {
      expect(mayAct('scope', 'patient', { from: 'adherence', to: 'full' })).toEqual({ ok: true })
    })

    it('lets the patient narrow it', () => {
      expect(mayAct('scope', 'patient', { from: 'full', to: 'adherence' })).toEqual({ ok: true })
    })

    it('REFUSES a recipient widening their own access', () => {
      // The single most important rule in this file.
      const r = mayAct('scope', 'recipient', { from: 'adherence', to: 'full' })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toMatch(/Only the patient/)
    })

    it('lets a recipient narrow it — declining to see more than they need', () => {
      expect(mayAct('scope', 'recipient', { from: 'full', to: 'adherence' })).toEqual({ ok: true })
    })

    it('refuses when no scope change was supplied', () => {
      expect(mayAct('scope', 'patient').ok).toBe(false)
    })
  })
})

describe('the policy numbers', () => {
  it('defaults to a window shorter than the ceiling, so renewal is a real decision', () => {
    expect(DEFAULT_SHARE_DAYS).toBeLessThan(MAX_SHARE_DAYS)
  })

  it('expires by default rather than running forever', () => {
    expect(DEFAULT_SHARE_DAYS).toBeGreaterThan(0)
    expect(Number.isFinite(MAX_SHARE_DAYS)).toBe(true)
  })

  it('caps live shares, so sharing cannot drift into broadcasting', () => {
    expect(MAX_ACTIVE_SHARES).toBeGreaterThan(1)
    expect(MAX_ACTIVE_SHARES).toBeLessThanOrEqual(25)
  })
})
