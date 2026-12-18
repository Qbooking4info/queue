import { APP_BRANDS, appPalettes, appEntry, dutyPalette } from '../../theme/queueTokens'
import type { AppKey } from '../../theme/queueTokens'

const APPS: AppKey[] = ['patient', 'doctor', 'hospital', 'ambulance']

/** Relative luminance, WCAG 2.1. */
function lum(hex: string) {
  const c = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

describe('per-app accents (handoff 2026-12-14)', () => {
  it('gives each app the accent the handoff names', () => {
    expect(APP_BRANDS.patient.light.primary).toBe('#0E766D')
    expect(APP_BRANDS.doctor.light.primary).toBe('#03254C')
    expect(APP_BRANDS.hospital.light.primary).toBe('#047857')
    expect(APP_BRANDS.ambulance.light.primary).toBe('#8E1230')
  })

  it('never gives two apps the same action colour', () => {
    for (const mode of ['light', 'dark'] as const) {
      const used = APPS.map(a => appPalettes(a)[mode].q.primary)
      expect(new Set(used).size).toBe(APPS.length)
    }
  })

  it('moves `teal` with `primary`, so nothing is left teal in a navy app', () => {
    for (const a of APPS) {
      for (const mode of ['light', 'dark'] as const) {
        const q = appPalettes(a)[mode].q
        expect(q.teal).toBe(q.primary)
        // The bridged v3.1 names read by ~83 older files follow too.
        expect(appPalettes(a)[mode].accent).toBe(q.primary)
      }
    }
  })

  it('keeps the patient app exactly where it was', () => {
    expect(appPalettes('patient').light.id).toBe('paper')
    expect(appPalettes('patient').dark.id).toBe('ink')
  })

  it('carries its label on a filled button, in both themes', () => {
    for (const a of APPS) {
      for (const mode of ['light', 'dark'] as const) {
        const q = appPalettes(a)[mode].q
        // 4.5:1 is AA for the button labels in this kit, which are 14-15px.
        expect(contrast(q.primary, q.onPrimary)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('carries white on the entry ground', () => {
    for (const a of APPS) {
      // The sign-in heading is 30px/800, so 3:1 is the bar it has to clear;
      // the body copy over it is checked against 4.5 in the token comments.
      expect(contrast(appEntry(a).bg, '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('leaves the duty washes un-accented', () => {
    // On break and off duty mean "not taking patients" -- an app's own action
    // colour showing through would be the one live-looking thing on screen.
    for (const a of APPS) {
      expect(dutyPalette('dark', 'on_break', a).id).toBe('ink-break')
      expect(dutyPalette('light', 'off_duty', a).id).toBe('paper-off')
      expect(dutyPalette('dark', 'on_duty', a).q.primary).toBe(APP_BRANDS[a].dark.primary)
    }
  })

  it('keeps the warm dot out of every palette', () => {
    // `you` is the only orange in the system; an accent that drifted into it
    // would make the mark's dot stop meaning "your turn".
    for (const a of APPS) {
      expect(APP_BRANDS[a].mark.light.you).toBe('#FF7A59')
      expect(APP_BRANDS[a].mark.dark.you).toBe('#FF7A59')
      expect(APP_BRANDS[a].light.primary).not.toBe('#FF7A59')
    }
  })
})
