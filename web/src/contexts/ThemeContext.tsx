'use client'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

// Structural scale, not color -- identical across both palettes, and numerically
// mirrored in packages/shared/contexts/ThemeContext.tsx's own `scale` (mobile) so a
// card or button is the same size on web and mobile even though the two token
// systems aren't code-shared (web isn't in the npm workspace @queue/shared lives in).
const scale = {
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 },
  radius:  { sm: 10, md: 14, lg: 20, pill: 99 },
  font:    { xs: 11, sm: 12, base: 13, md: 14, lg: 16, xl: 18, title: 22, hero: 26 },
}

/**
 * Palette: the 2026-11-30 handoff, same tokens as the four mobile apps.
 *
 * Measured from the handoff's own two desktop screens -- doctor/Workbench.html
 * and hospital/FrontDeskDesktop.html -- which turn out to use *no*
 * desktop-specific colours at all: every literal in them is one of the mobile
 * tokens. So this file is a hand mirror of `packages/shared/theme/
 * queueTokens.ts` (`qLight` / `qDark`), translated into this file's own token
 * vocabulary. Hand-mirrored rather than imported because `web/` is not in the
 * npm workspace that `@queue/shared` lives in; when you change one, change both.
 *
 * Ids stay 'forest' (dark) and 'clinical' (light) so saved preferences and every
 * page keep working, and every key keeps its name so no page needs editing.
 *
 * Two deliberate departures from the handoff, both recorded at the line:
 * `borderDark` is extrapolated past the handoff's hairline range, and the
 * navigation rail keeps its teal panel instead of becoming the page ground.
 * Both explained below.
 */
export const themes = {
  forest: {
    id: 'forest' as const,
    ...scale,
    bg:           '#0B1114',   // page
    bgAlt:        '#0E161A',   // inputs, and the ground a card sits in
    card:         '#111A1E',   // surface
    cardAlt:      '#162228',   // raised: modals, drawers, the active nav row
    border:       'rgba(255,255,255,0.10)',
    borderMed:    'rgba(255,255,255,0.13)',
    // NOT from the handoff, which stops at 0.14. The dashboard has a few places
    // (a table's outer frame, a drawer's edge against a raised surface) that
    // need a harder line than a 0.13 hairline can draw, and 0.14 next to 0.13 is
    // not a step anyone can see. 0.20 is the smallest value that reads as a
    // deliberate edge; it is an extension of the handoff's scale, not a colour
    // taken from it.
    borderDark:   'rgba(255,255,255,0.20)',
    // ── The navigation rail ──────────────────────────────────────────────
    // Deliberately NOT the handoff's rail. The handoff makes it the page ground
    // in dark and a white card in light; this product keeps the teal panel,
    // which is a decision taken after seeing both. Everything that sits on the
    // rail therefore has its own token here, because the rail is the one surface
    // in the dashboard whose luminance does not follow the theme -- it is dark
    // in both -- so a label that took its colour from `text` would be
    // near-black on teal in light mode. Measured values are on each line.
    // A real teal at the dark theme's luminance. The value this replaced
    // (#06100F) was a near-black that only read as teal next to the old
    // palette; at #0A2A26 the rail is recognisably the brand colour in both
    // themes, which is the point of keeping it.
    sidebar:      '#0A2A26',
    sidebarSel:   'rgba(255,255,255,0.18)',  // active row, 1.76:1 against the rail
    sidebarHov:   'rgba(255,255,255,0.08)',  // hover, deliberately below the active row
    sidebarInk:   '#FFFFFF',                 // active label, 15.31:1
    sidebarInkMuted: '#CCFBF1',              // idle label, 13.58:1
    sidebarSub:   '#99F6E4',                 // the hospital name under the mark, 12.14:1
    // White, not the accent: --focus-ring is teal, and a teal ring on a teal
    // rail is a ring you cannot see. White on this rail is 15.31:1.
    sidebarRing:  '#FFFFFF',
    accent:       '#2DD4BF',
    accentLight:  'rgba(45,212,191,0.13)',
    accentDark:   '#5EEAD4',   // emphasis above `accent`; the handoff has no such token
    accentMid:    'rgba(45,212,191,0.10)',
    accentBorder: 'rgba(45,212,191,0.30)',
    text:         '#F2F5F4',   // ink
    textSub:      '#C5CDCA',   // ink70
    textMuted:    '#A9B3B0',   // ink60
    red:          '#FFA39A',
    redLight:     'rgba(229,73,58,0.16)',
    amber:        '#F5CB74',
    amberLight:   'rgba(217,150,20,0.16)',
    blue:         '#93C5FD',
    blueLight:    'rgba(96,165,250,0.16)',
    info:         '#93C5FD',
    infoBg:       'rgba(96,165,250,0.16)',
    infoSubtle:   'rgba(96,165,250,0.10)',
    infoBorder:   'rgba(96,165,250,0.30)',
    // v3.1 had no purple and aliased it to amber. The handoff's token set does
    // carry a plum, for the one status that is neither a warning nor an error,
    // so these stop being a lie about the colour they name.
    purple:       '#F0ABFC',
    purpleLight:  'rgba(232,121,249,0.18)',
    rowAlt:       'rgba(255,255,255,0.05)',
    toggleTrack:  'rgba(45,212,191,0.25)',
    toggleThumb:  '#2DD4BF',
  },
  clinical: {
    id: 'clinical' as const,
    ...scale,
    bg:           '#F2F4F3',   // page -- warmer and a shade darker than v3.1's #F8FAFC
    bgAlt:        '#EEF2F1',   // muted
    card:         '#FFFFFF',   // surface
    cardAlt:      '#F2F4F3',   // an inset panel inside a white card: the page ground
    border:       'rgba(16,24,21,0.11)',
    borderMed:    'rgba(16,24,21,0.12)',
    // Extrapolated, for the same reason as the dark theme's. See there.
    borderDark:   'rgba(16,24,21,0.20)',
    // ── The navigation rail ──────────────────────────────────────────────
    // Deliberately NOT the handoff's rail. The handoff makes it the page ground
    // in dark and a white card in light; this product keeps the teal panel,
    // which is a decision taken after seeing both. Everything that sits on the
    // rail therefore has its own token here, because the rail is the one surface
    // in the dashboard whose luminance does not follow the theme -- it is dark
    // in both -- so a label that took its colour from `text` would be
    // near-black on teal in light mode. Measured values are on each line.
    // brand.logo.light.cross -- the deepest teal in the mark.
    sidebar:      '#134E4A',
    sidebarSel:   'rgba(255,255,255,0.18)',  // active row, 1.64:1 against the rail
    sidebarHov:   'rgba(255,255,255,0.08)',  // hover
    sidebarInk:   '#FFFFFF',                 // active label, 9.48:1
    sidebarInkMuted: '#CCFBF1',              // idle label, 8.41:1
    sidebarSub:   '#99F6E4',                 // 7.52:1
    sidebarRing:  '#FFFFFF',                 // 9.48:1; see the dark note
    accent:       '#0E766D',
    accentLight:  '#E6F3F1',
    accentDark:   '#134E4A',
    accentMid:    'rgba(14,118,109,0.10)',
    accentBorder: 'rgba(14,118,109,0.30)',
    text:         '#141716',   // ink
    textSub:      '#3A4542',   // ink70
    textMuted:    '#56605D',   // ink60
    red:          '#B42318',
    redLight:     '#FDECEA',
    amber:        '#8A5300',
    amberLight:   '#FFF1D6',
    blue:         '#1D4ED8',
    blueLight:    '#DBEAFE',
    info:         '#2563EB',
    infoBg:       'rgba(37,99,235,0.12)',
    infoSubtle:   'rgba(37,99,235,0.08)',
    infoBorder:   'rgba(37,99,235,0.30)',
    purple:       '#A21CAF',
    purpleLight:  '#FAE8FF',
    rowAlt:       'rgba(16,24,21,0.05)',
    toggleTrack:  'rgba(14,118,109,0.20)',
    toggleThumb:  '#0E766D',
  },
}

export type Theme = typeof themes.forest | typeof themes.clinical
export type ThemeId = 'forest' | 'clinical'

export type ThemePreference = 'light' | 'dark' | 'system'

interface ThemeContextValue {
  theme: Theme
  themeId: ThemeId
  /** What the user picked; 'system' follows the OS setting. */
  preference: ThemePreference
  setPreference: (p: ThemePreference) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: themes.clinical,
  themeId: 'clinical',
  preference: 'system',
  setPreference: () => {},
  toggleTheme: () => {},
})

export const useTheme = () => useContext(ThemeContext)

const STORAGE_KEY = 'qb_dashboard_theme'

// Stored values: 'light' | 'dark' | 'system'. Older builds stored the theme ids
// 'clinical' / 'forest'; those read back as light / dark.
function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'clinical') return 'light'
    if (v === 'dark' || v === 'forest') return 'dark'
  } catch { /* storage blocked: fall through */ }
  return 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('system')
  const [systemDark, setSystemDark] = useState(false)

  useEffect(() => {
    setPreferenceState(readPreference())
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemDark(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const themeId: ThemeId = (preference === 'dark' || (preference === 'system' && systemDark)) ? 'forest' : 'clinical'

  // Mirror the active theme onto the document as data-theme, so plain CSS
  // (globals.css skeleton shimmer, etc.) can react to it too. Written in an effect
  // so the server render and the first client render stay identical.
  useEffect(() => {
    document.documentElement.dataset.theme = themeId === 'forest' ? 'dark' : 'light'
  }, [themeId])

  const setPreference = (p: ThemePreference) => {
    setPreferenceState(p)
    try { localStorage.setItem(STORAGE_KEY, p) } catch { /* not persisted */ }
  }
  const toggleTheme = () => setPreference(themeId === 'forest' ? 'light' : 'dark')

  return (
    <ThemeContext.Provider value={{ theme: themes[themeId], themeId, preference, setPreference, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
