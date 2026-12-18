/**
 * The v4 design-handoff palettes, straight from the designer's tokens.json
 * (the `queue-<app>-screens` handoff, 2026-11-30 -- one shared tokens.json for
 * all four apps, verified byte-identical across the four zips).
 *
 * These are a SECOND pair of palettes, not a replacement: ThemeProvider still
 * defaults to forest/clinical, and an app opts in by passing `palettes` (see
 * ThemeContext). That is what makes "one app at a time" possible -- the patient
 * app renders on paper/ink while doctor, hospital and ambulance keep the v3.1
 * look until their own redesign lands.
 *
 * Every key of the existing Theme shape is filled in, because ~83 files read
 * `useTheme()` and a missing key renders as `undefined` (transparent) rather
 * than failing loudly. The handoff's own vocabulary (surface/elev/ink70/sel/
 * field/tab/map/road, and the amber/green/red fill+bg families) is added on top
 * as `q`, so new screens can speak the designer's names instead of guessing
 * which v3.1 key happens to hold the same colour.
 */

const scale = {
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 },
  radius:  { sm: 10, md: 14, lg: 20, pill: 99 },
  font:    { xs: 11, sm: 12, base: 13, md: 14, lg: 16, xl: 18, title: 22, hero: 26 },
}

/**
 * The Queue mark and the motion curves.
 *
 * The mark is a plus sign built from two overlapping rounded bars with a dot at
 * the crossing -- the person whose turn it is. It is drawn, not an image, so it
 * can re-colour per theme (see components/ui/QueueMark.tsx): the bars go lighter
 * on a dark ground so the mark keeps the same visual weight in both.
 *
 * `you` is the one warm colour in the whole system and is never themed. It is
 * also the reason nothing else in the UI may use orange.
 */
export const brand = {
  logo: {
    light: { h: '#13B8A7', v: '#0E766D', cross: '#134E4A' },
    dark:  { h: '#2DD4BF', v: '#17A898', cross: '#0E766D' },
    you: '#FF7A59',
    /** Kept so the old PNG-era callers still typecheck; the drawn mark ignores it. */
    tile: '#0F4A43', bar: '#FFFFFF', arm: '#D6E4E1',
  },
  motion: {
    // Both are the designer's cubic-beziers. react-native-reanimated's Easing
    // takes the same four control points.
    easeOut: [0.23, 1, 0.32, 1] as const,
    drawer:  [0.32, 0.72, 0, 1] as const,
    pressScale: 0.97,
  },
}

/**
 * The handoff's own token names. `q` is where a redesigned screen reads from;
 * the flat v3.1 keys below exist so shared components written against the old
 * vocabulary keep rendering correctly on these palettes.
 */
export interface QTokens {
  bg: string; surface: string; elev: string
  ink: string; ink70: string; ink60: string
  teal: string; primary: string; onPrimary: string
  red: string; redFill: string; redBg: string
  amber: string; amberFill: string; amberBg: string
  green: string; greenFill: string; greenBg: string
  /** Informational, nobody's fault. Carries the outcome of a booking the
   *  hospital never decided on, so it must not read as a rejection. */
  blue: string; blueFill: string; blueBg: string
  /** The one hue nothing else in the system uses, so "No show" is legible at a
   *  glance without borrowing red (a decision) or amber (act now). Plum rather
   *  than violet: violet sat 39 degrees from blue, and blue carries "Not
   *  approved" -- the one label No show must never be confused with, since a
   *  booking can be both at once. Plum is 70 degrees off blue and 51 off red. */
  plum: string; plumFill: string; plumBg: string
  muted: string; sel: string; field: string; tab: string
  /** `sel` as an opaque fill. The handoff draws a tinted surface two ways: an
   *  alpha wash over whatever is behind it, and a solid chip. In light both are
   *  the same colour, but in dark the alpha (`sel`) composites over an unknown
   *  ground while the solid (`#17302C`) does not -- so an icon tile painted
   *  with the alpha comes out visibly lighter on `elev` than on `bg`. Icon
   *  tiles, pressed segments and chips take this one; overlays take `sel`. */
  selSolid: string
  /** Secondary text *on* a tinted surface. On dark grounds the neutral `ink60`
   *  reads faintly lilac against teal, so the handoff shifts it teal-ward; in
   *  light the neutral already sits correctly and this is just `ink60`. */
  onSel: string
  /** Ground behind an illustrated avatar, and the fallback when there is no
   *  photo. Deliberately the same value in both themes: the avatar artwork is
   *  drawn for a pale ground and inverts badly. */
  avatar: string
  /** The selected segment of a segmented control. Not `surface`: the control
   *  itself sits on `muted`, so the selected segment has to lift off that. */
  segOn: string
  /** The handoff's one-step card shadow, as a colour. */
  shadow: string
  map: string; road: string
  /** Hairline between rows and around cards. The handoff draws these as an
   *  ink alpha in light and a chalk alpha in dark, not as a named token. */
  line: string
}

const qLight: QTokens = {
  // The page is a very light grey and cards are pure white, so a card reads as
  // a card without a shadow having to prove it. The previous pair was warm
  // (#F3F2ED paper); this one is neutral-to-cool, which is why every ink and
  // neutral below shifted green-ward with it rather than being left alone.
  bg: '#F2F4F3', surface: '#FFFFFF', elev: '#FFFFFF',
  ink: '#141716', ink70: '#3A4542', ink60: '#56605D',
  teal: '#0E766D', primary: '#0E766D', onPrimary: '#FFFFFF',
  // Two reds, because they do different jobs: #B42318 is the one that carries
  // text on `redBg` (5.75:1), and #C62F22 is the filled SOS button that has
  // white on top of it (5.48:1). Using the text red as a fill fails white.
  red: '#B42318', redFill: '#C62F22', redBg: '#FDECEA',
  amber: '#8A5300', amberFill: '#D97706', amberBg: '#FFF1D6',
  green: '#1B7A4B', greenFill: '#10B981', greenBg: '#DCF4E6',
  // Blue and plum are not in the handoff's tokens.json. They stay because the
  // status map below needs a hue for "not approved" and one for "no show", and
  // borrowing amber or red for either would overload a colour that already
  // means something specific. See the plum note on the interface above.
  blue: '#1D4ED8', blueFill: '#2563EB', blueBg: '#DBEAFE',
  plum: '#A21CAF', plumFill: '#C026D3', plumBg: '#FAE8FF',
  muted: '#EEF2F1', sel: '#E6F3F1', field: '#FFFFFF', tab: '#FFFFFF',
  selSolid: '#E6F3F1', onSel: '#56605D', avatar: '#DDEEEA', segOn: '#FFFFFF',
  shadow: 'rgba(16,24,21,0.05)',
  map: '#E4E9E7', road: '#FFFFFF',
  line: 'rgba(16,24,21,0.11)',
}

// tokens.json's `dark` and `night` are identical; one palette covers both.
const qDark: QTokens = {
  bg: '#0B1114', surface: '#111A1E', elev: '#162228',
  // The inks warmed very slightly green, matching the light palette's shift.
  ink: '#F2F5F4', ink70: '#C5CDCA', ink60: '#A9B3B0',
  // primary is now the full #2DD4BF rather than the dimmer #14B8A6 (9.48:1 on
  // `surface`), and `onPrimary` darkened to #04211E to stay legible on top of
  // it (9.09:1) now that the ground beneath it is brighter.
  teal: '#2DD4BF', primary: '#2DD4BF', onPrimary: '#04211E',
  red: '#FFA39A', redFill: '#E5493A', redBg: 'rgba(229,73,58,0.16)',
  amber: '#F5CB74', amberFill: '#D97706', amberBg: 'rgba(217,150,20,0.16)',
  green: '#7FDDA8', greenFill: '#10B981', greenBg: 'rgba(60,200,120,0.15)',
  blue: '#93C5FD', blueFill: '#2563EB', blueBg: 'rgba(96,165,250,0.16)',
  plum: '#F0ABFC', plumFill: '#C026D3', plumBg: 'rgba(232,121,249,0.18)',
  // `muted` is an alpha here rather than a fixed #162228, so a muted row tints
  // whatever is beneath it instead of punching one grey through `bg` and `elev`
  // alike. `selSolid` below is the opposite case and stays opaque on purpose.
  muted: 'rgba(255,255,255,0.06)', sel: 'rgba(45,212,191,0.13)',
  field: '#0E161A', tab: '#0E161A',
  selSolid: '#17302C', onSel: '#B4CCC7', avatar: '#DDEEEA', segOn: '#162228',
  shadow: 'rgba(0,0,0,0.18)',
  map: '#0E1A1D', road: '#1B2A2F',
  line: 'rgba(255,255,255,0.10)',
}

/** Maps a handoff palette onto the v3.1 key names every existing screen reads. */
function bridge(id: string, q: QTokens, dark: boolean) {
  const isDark = dark
  return {
    id,
    ...scale,
    q,
    brand,
    /** Whether this palette is a dark one. Read this instead of comparing ids:
     *  there are now eight palettes and there will be more, so `id === 'forest'`
     *  silently answers "light" for every dark palette that is not forest. It is
     *  passed in rather than derived, because the duty palettes below are dark
     *  without being called 'ink'. */
    isDark,

    canvasBg:    q.bg,
    cardBg:      q.surface,
    cardBorder:  q.line,
    accent:      q.primary,
    accentDark:  q.teal,
    accentBg:    q.sel,
    accentBgMid: q.sel,
    accentBorder:`${q.primary}4D`,          // ~30% -- the handoff draws selected borders this way
    successSubtle: q.greenBg,
    successBorder: `${q.greenFill}4D`,
    textPrimary:  q.ink,
    textSecondary:q.ink70,
    textMuted:    q.ink60,
    danger:       q.red,
    info:         isDark ? '#60A5FA' : '#1D4ED8',
    dangerBg:     q.redBg,
    dangerSubtle: q.redBg,
    dangerBorder: `${q.redFill}4D`,
    dangerStrong: `${q.redFill}66`,
    infoBg:       isDark ? 'rgba(96,165,250,0.14)' : '#DBEAFE',
    infoSubtle:   isDark ? 'rgba(96,165,250,0.10)' : '#EFF6FF',
    infoBorder:   isDark ? 'rgba(96,165,250,0.30)' : 'rgba(29,78,216,0.30)',

    // Status map. The handoff gives every pill a flat tinted ground and no
    // border, so border is set to transparent rather than to an alpha of the
    // fill -- a visible ring is the v3.1 look, not this one.
    statusOpen:      { bg: q.sel,     text: q.primary, border: 'transparent' },
    statusBusy:      { bg: q.amberBg, text: q.amber,   border: 'transparent' },
    statusVirtual:   { bg: isDark ? 'rgba(96,165,250,0.14)' : '#DBEAFE',
                       text: isDark ? '#93C5FD' : '#1D4ED8', border: 'transparent' },
    statusCancelled: { bg: q.muted,   text: q.ink60,   border: 'transparent' },
    statusApproval:  { bg: q.amberBg, text: q.amber,   border: 'transparent' },
    statusProgress:  { bg: q.primary, text: q.onPrimary, border: 'transparent' },
    statusNeutral:   { bg: q.muted,   text: q.ink60,   border: 'transparent' },
    statusSuccess:   { bg: q.greenBg, text: q.green,   border: 'transparent' },

    bannerBg:     q.elev,
    bannerBorder: q.line,
    inputBg:      q.field,
    inputBorder:  q.line,
    starColor:    q.amber,
    splashBg:     isDark ? q.bg : brand.logo.tile,
  }
}

/** Light. The patient and hospital apps default to this one. */
export const paper = bridge('paper', qLight, false)
/** Dark. The doctor and ambulance apps will default to this one. */
export const ink = bridge('ink', qDark, true)

/* ──────────────────────────────────────────────────────────────────────────
 * Duty palettes
 *
 * A clinician who has stepped out of the room, or gone home, should be able to
 * tell from across the room -- or from a glance at a locked phone -- that the
 * app is not sending them patients. A pill that reads "On break" does not carry
 * that far; the colour of the whole screen does.
 *
 * So duty is a palette, not a badge. On break warms the entire surface to amber
 * and makes amber the action colour; off duty drains it to slate. Every screen
 * in the app re-themes at once, because the state is about the person, not the
 * screen they happen to be on.
 *
 * Only the tokens that carry the signal move. Type colours, triage red and the
 * green of a completed thing stay exactly where they are: a critical result is
 * the same red whether or not the doctor is on a break, and dimming it to suit
 * a theme would be a clinical lie.
 * ────────────────────────────────────────────────────────────────────────── */

export type DutyState = 'on_duty' | 'on_break' | 'off_duty'

/** On break, light: a warm cream wash with a dark-amber action colour. */
const qLightBreak: QTokens = {
  ...qLight,
  bg: '#FBF2DC', surface: '#FEFAEE', elev: '#FFFDF6',
  primary: '#92590B', onPrimary: '#FFFFFF',
  muted: '#F3E7C9', sel: '#F7E4B5', field: '#FFFDF6', tab: '#FDF6E3',
  // The tinted-surface tokens follow the wash, or an icon tile would stay teal
  // in the middle of an amber screen and read as a live action.
  selSolid: '#F7E4B5', onSel: '#6B4A0A', segOn: '#FFFDF6',
  map: '#EFE3C6', road: '#FFFDF6',
  line: 'rgba(80,53,6,0.14)',
}

/** Off duty, light: the colour drains out, and so does the action colour. */
const qLightOff: QTokens = {
  ...qLight,
  bg: '#EEEFF1', surface: '#FFFFFF', elev: '#FFFFFF',
  primary: '#55606E', onPrimary: '#FFFFFF',
  teal: '#55606E',
  muted: '#E6E8EB', sel: '#E2E5EA', field: '#FFFFFF', tab: '#FFFFFF',
  selSolid: '#E2E5EA', onSel: '#4A5560', segOn: '#FFFFFF',
  map: '#E4E6E9', road: '#FFFFFF',
  line: 'rgba(17,24,32,0.10)',
}

/** On break, dark: warm near-black, with the bright amber a dark room needs. */
const qDarkBreak: QTokens = {
  ...qDark,
  bg: '#171206', surface: '#1F1809', elev: '#28200C',
  ink: '#F2E9D8', ink70: '#CDBE9E', ink60: '#A89877',
  primary: '#F5C518', onPrimary: '#241A02',
  muted: '#241C0B', sel: 'rgba(245,197,24,0.16)', field: '#1A1407', tab: '#151005',
  selSolid: '#332611', onSel: '#D8C49A', segOn: '#28200C',
  map: '#1B1508', road: '#2A2110',
  line: 'rgba(245,228,180,0.12)',
}

/** Off duty, dark: cool slate, and an action colour that is plainly not teal. */
const qDarkOff: QTokens = {
  ...qDark,
  bg: '#14171A', surface: '#1B1F23', elev: '#22272C',
  ink: '#E2E8F0', ink70: '#AEB7C2', ink60: '#8C96A2',
  primary: '#B9BEC4', onPrimary: '#14171A',
  teal: '#B9BEC4',
  muted: '#1F2429', sel: 'rgba(185,190,196,0.14)', field: '#16191D', tab: '#111417',
  selSolid: '#262C33', onSel: '#A6AFB9', segOn: '#22272C',
  map: '#171B1F', road: '#262C32',
  line: 'rgba(226,232,240,0.10)',
}

export const paperBreak = bridge('paper-break', qLightBreak, false)
export const paperOff   = bridge('paper-off',   qLightOff,   false)
export const inkBreak   = bridge('ink-break',   qDarkBreak,  true)
export const inkOff     = bridge('ink-off',     qDarkOff,    true)

/**
 * The banner that sits above everything while a person is not taking patients.
 * Its ground is the duty colour at full strength -- the one place the palette
 * shouts rather than tints -- so it reads from a glance at a locked phone.
 */
export interface DutyBannerTokens { bg: string; ink: string; pill: string; onPill: string }

export const dutyBanner: Record<'light' | 'dark', Record<Exclude<DutyState, 'on_duty'>, DutyBannerTokens>> = {
  light: {
    on_break: { bg: '#F0B429', ink: '#3B2A06', pill: '#92590B', onPill: '#FFFBEB' },
    off_duty: { bg: '#5A6472', ink: '#FFFFFF', pill: '#E7E9EC', onPill: '#2A313B' },
  },
  dark: {
    on_break: { bg: '#F5C518', ink: '#241A02', pill: '#7A5A05', onPill: '#FFF7DB' },
    off_duty: { bg: '#4A515A', ink: '#F1F5F9', pill: '#D7DBE0', onPill: '#20262C' },
  },
}

/* ──────────────────────────────────────────────────────────────────────────
 * The priority tile
 *
 * One tile on the patient's home screen carries whatever the patient is in the
 * middle of -- the appointment they have booked, the queue they are standing
 * in, the care plan they are working through. It is the reason most people open
 * the app at all, and on a scrolling page of white cards it was indistinguishable
 * from the hospital list below it.
 *
 * So it gets its own ground: the dark teal the Queue mark is built on. That
 * makes it the one saturated surface on the screen, which is also why nothing
 * else may use these tokens -- a second dark-teal tile would cost the first one
 * its meaning.
 *
 * The tile inverts, so it cannot read from `q`: on the light palette `q.ink` is
 * near-black and would vanish into this ground. These are the inverted set, and
 * they are a flat record rather than a key on the theme because the duty
 * palettes (amber on break, slate off duty) must not re-tint it -- duty belongs
 * to clinicians, and this tile is only ever on a patient's phone.
 *
 * Contrast against the ground, measured: ink 9.8:1 light / 10.4:1 dark, ink70
 * 6.4:1 / 6.8:1, ink60 4.8:1 / 5.1:1, accent 7.1:1 / 7.6:1. The dark variant is
 * lifted off #0B1114 rather than darkened, or the tile would read as a hole in
 * the page instead of the thing in front.
 * ────────────────────────────────────────────────────────────────────────── */

export interface PriorityTokens {
  bg: string
  ink: string; ink70: string; ink60: string
  /** Hairline for the divisions inside the tile. */
  line: string
  /** The mint that carries a figure the patient is reading off the tile. */
  accent: string
  /** A status pill that is only informing. */
  pillBg: string; pillInk: string
  /** A status pill for the states that need the patient to act. */
  urgentBg: string; urgentInk: string
  /** Press feedback on the tile's own rows and actions. */
  pressed: string
}

export const priorityTile: Record<'light' | 'dark', PriorityTokens> = {
  light: {
    bg: brand.logo.tile,                      // #0F4A43 -- the mark's own teal
    ink: '#FFFFFF',
    ink70: 'rgba(255,255,255,0.80)',
    ink60: 'rgba(255,255,255,0.66)',
    line: 'rgba(255,255,255,0.15)',
    accent: '#5EEAD4',
    pillBg: 'rgba(255,255,255,0.17)', pillInk: '#FFFFFF',
    urgentBg: '#F0B429', urgentInk: '#3B2A06',
    pressed: 'rgba(255,255,255,0.09)',
  },
  dark: {
    bg: '#0C3B36',
    ink: '#ECFDF5',
    ink70: 'rgba(236,253,245,0.78)',
    ink60: 'rgba(236,253,245,0.64)',
    line: 'rgba(236,253,245,0.14)',
    accent: '#5EEAD4',
    pillBg: 'rgba(236,253,245,0.15)', pillInk: '#ECFDF5',
    urgentBg: '#F5C518', urgentInk: '#241A02',
    pressed: 'rgba(236,253,245,0.08)',
  },
}

/* ──────────────────────────────────────────────────────────────────────────
 * The entry ground
 *
 * Splash, sign in and create account are solid teal in BOTH themes. That is a
 * deliberate break from everything else in the system, and it is the only one.
 *
 * The reason is that these three screens are the only ones a person sees before
 * the app knows who they are -- which means before it knows anything about
 * them at all. Rendering them in the viewer's theme would make the first thing
 * Queue ever shows a stranger a grey form, and would make the moment of signing
 * in look different on two phones standing side by side. A fixed ground makes
 * the front door the same door every time.
 *
 * It also means these screens cannot read from `q`: on the light palette `ink`
 * is near-black and would disappear into this teal. So they take their colours
 * from here, where the values are already inverted for a saturated ground.
 *
 * Contrast on #0E766D, measured: text 5.48:1, textMuted 4.51:1, outline 3.54:1.
 * The white card carries ordinary `q` colours, because its own ground is white.
 *
 * One departure from tokens.json: its `textMuted` is rgba(255,255,255,0.82),
 * which measures 4.24:1 -- under AA for body text. Raised to 0.86 (4.51:1),
 * the smallest step that clears it. The design intent, muted white on teal, is
 * unchanged; it is two percent less muted.
 * ────────────────────────────────────────────────────────────────────────── */
export interface EntryTokens {
  /** The full-bleed teal. Same value as `qLight.primary`, which is why the
   *  drawn mark's light variant sits on it correctly without a third palette. */
  bg: string
  /** A card or sheet lifted off the teal -- a sign-in form, for instance. */
  card: string
  /** Headings and body set directly on the teal. */
  text: string
  /** Supporting copy on the teal. 4.51:1 -- do not take this alpha any lower;
   *  it is already sitting on the AA threshold. */
  textMuted: string
  /** A field or secondary button drawn on the teal. */
  field: string
  /** Decorative hairlines *inside* the teal -- a divider between two blocks of
   *  copy. Not for anything a finger aims at: at 1.53:1 it is well under the
   *  3:1 that a control boundary needs. Use `outline` for those. */
  line: string
  /** The edge of an actual control on the teal: a secondary button's border, a
   *  field's outline. 3.54:1, which clears the 3:1 for non-text contrast. */
  outline: string
  /** A filled button on the teal: white ground, teal label. The primary action
   *  inverts here, because a teal button on teal would have no edge. */
  onLight: string
}

export const entry: EntryTokens = {
  bg: '#0E766D',
  card: '#FFFFFF',
  text: '#FFFFFF',
  textMuted: 'rgba(255,255,255,0.86)',
  field: 'rgba(255,255,255,0.12)',
  line: 'rgba(255,255,255,0.22)',
  outline: 'rgba(255,255,255,0.70)',
  onLight: '#0E766D',
}

/* ──────────────────────────────────────────────────────────────────────────
 * Per-app accents  (handoff `queue-app-themes`, 2026-12-14)
 *
 * The four apps stop sharing one teal. Everything else in the system -- every
 * ground, every ink, every neutral, both reds, amber, green -- is identical
 * across them; only the action colour moves, and it moves because the four
 * audiences are different people in different rooms:
 *
 *     patient    teal   #0E766D   unchanged, and the colour of the brand
 *     doctor     navy   #03254C   a clinical instrument, not a consumer app
 *     hospital   jade   #047857   the operations desk, adjacent to the brand
 *     ambulance  crimson #8E1230  a vehicle livery, read at speed
 *
 * Dark is not the same hue dimmed: a #03254C navy on a #0B1114 ground is
 * invisible, so each dark accent is the hue lifted to a tint that carries on
 * near-black, and `onPrimary` becomes the deep version. That inversion is the
 * handoff's (doctor dark #7AA7E0 on #03254C, hospital #34D399 on #022C22,
 * ambulance #F2788F on #4A0614); the tinted-surface values that go with them
 * (`selSolid`, `onSel`) are not in the handoff and are derived here.
 *
 * The one thing to watch, and the reason this comment exists: the ambulance
 * accent is a red. `redFill` (#C62F22) still means an emergency, and crimson
 * is now an ordinary button. They are 45 degrees apart in hue and the crimson
 * is much darker, but on a crew's phone in daylight that is a thinner margin
 * than any other pair in the system. Triage red is never drawn as a plain
 * button in that app for exactly this reason.
 * ────────────────────────────────────────────────────────────────────────── */

export type AppKey = 'patient' | 'doctor' | 'hospital' | 'ambulance'

/** The colours of the drawn mark (components/ui/QueueMark.tsx). */
export interface MarkColors {
  /** The long horizontal arm: the queue. */
  arm: string
  /** The vertical bar that crosses it. */
  bar: string
  /** The two people already waiting, nearest the front last. */
  queued: string
  /** You. Never themed, never any other colour. */
  you: string
}

export interface AppBrand {
  key: AppKey
  /** As it appears under the icon on a home screen. */
  name: string
  light: { primary: string; sel: string; selSolid: string; onSel: string }
  dark: { primary: string; onPrimary: string; sel: string; selSolid: string; onSel: string }
  /** The full-bleed ground of splash, sign in and create account. */
  entry: string
  mark: { light: MarkColors; dark: MarkColors; onAccent: MarkColors }
  /** The launcher icon, for scripts/gen-app-icons.py. */
  icon: { from: string; to: string; arm: string; queued: string }
}

export const APP_BRANDS: Record<AppKey, AppBrand> = {
  patient: {
    key: 'patient', name: 'Queue',
    light: { primary: '#0E766D', sel: '#E6F3F1', selSolid: '#E6F3F1', onSel: '#56605D' },
    dark:  { primary: '#2DD4BF', onPrimary: '#04211E', sel: 'rgba(45,212,191,0.13)',
             selSolid: '#17302C', onSel: '#B4CCC7' },
    entry: '#0E766D',
    mark: {
      light:    { arm: '#D6E5E3', bar: '#0E766D', queued: '#0E766D', you: '#FF7A59' },
      dark:     { arm: '#1D4A45', bar: '#2DD4BF', queued: '#2DD4BF', you: '#FF7A59' },
      onAccent: { arm: 'rgba(255,255,255,0.72)', bar: '#FFFFFF', queued: '#0E766D', you: '#FF7A59' },
    },
    icon: { from: '#13786F', to: '#0C5753', arm: '#D6E5E3', queued: '#0E766D' },
  },
  doctor: {
    key: 'doctor', name: 'Queue Doctor',
    light: { primary: '#03254C', sel: '#E6ECF5', selSolid: '#DAE3EF', onSel: '#03254C' },
    dark:  { primary: '#7AA7E0', onPrimary: '#03254C', sel: 'rgba(122,167,224,0.13)',
             selSolid: '#132840', onSel: '#B9CCE4' },
    entry: '#03254C',
    mark: {
      light:    { arm: '#D7E1EE', bar: '#03254C', queued: '#03254C', you: '#FF7A59' },
      dark:     { arm: '#1B3350', bar: '#7AA7E0', queued: '#7AA7E0', you: '#FF7A59' },
      onAccent: { arm: 'rgba(255,255,255,0.72)', bar: '#FFFFFF', queued: '#03254C', you: '#FF7A59' },
    },
    icon: { from: '#0B3D75', to: '#03254C', arm: '#D7E1EE', queued: '#03254C' },
  },
  hospital: {
    key: 'hospital', name: 'Queue Hospital',
    light: { primary: '#047857', sel: '#E0F3EC', selSolid: '#D3EDE3', onSel: '#047857' },
    dark:  { primary: '#34D399', onPrimary: '#022C22', sel: 'rgba(52,211,153,0.13)',
             selSolid: '#0F2F26', onSel: '#A7D8C6' },
    entry: '#047857',
    mark: {
      light:    { arm: '#D1EDE3', bar: '#047857', queued: '#047857', you: '#FF7A59' },
      dark:     { arm: '#14402F', bar: '#34D399', queued: '#34D399', you: '#FF7A59' },
      onAccent: { arm: 'rgba(255,255,255,0.72)', bar: '#FFFFFF', queued: '#047857', you: '#FF7A59' },
    },
    icon: { from: '#08946B', to: '#065F46', arm: '#D1EDE3', queued: '#065F46' },
  },
  ambulance: {
    key: 'ambulance', name: 'Queue Ambulance',
    light: { primary: '#8E1230', sel: '#F8E5E9', selSolid: '#F3D6DC', onSel: '#8E1230' },
    dark:  { primary: '#F2788F', onPrimary: '#4A0614', sel: 'rgba(242,120,143,0.13)',
             selSolid: '#3A1520', onSel: '#E8B9C3' },
    entry: '#8E1230',
    mark: {
      light:    { arm: '#F3D6DC', bar: '#8E1230', queued: '#8E1230', you: '#FF7A59' },
      dark:     { arm: '#4A1A26', bar: '#F2788F', queued: '#F2788F', you: '#FF7A59' },
      onAccent: { arm: 'rgba(255,255,255,0.72)', bar: '#FFFFFF', queued: '#8E1230', you: '#FF7A59' },
    },
    icon: { from: '#A8162F', to: '#6B0A1D', arm: '#F3D6DC', queued: '#7A0C22' },
  },
}

/** The base palette with one app's action colour swapped in. */
function accented(q: QTokens, b: AppBrand, dark: boolean): QTokens {
  const a = dark ? b.dark : b.light
  return {
    ...q,
    primary: a.primary,
    // `teal` is the handoff's name for the brand hue, which several components
    // read directly. It moves with `primary` -- an app with a navy action
    // colour and a teal anything is just a bug with a nice name.
    teal: a.primary,
    onPrimary: dark ? b.dark.onPrimary : '#FFFFFF',
    sel: a.sel, selSolid: a.selSolid, onSel: a.onSel,
  }
}

const APP_PALETTES: Record<AppKey, { light: ReturnType<typeof bridge>; dark: ReturnType<typeof bridge> }> = {
  patient:   { light: paper, dark: ink },   // the base pair already is the patient's
  doctor:    { light: bridge('paper-doctor',    accented(qLight, APP_BRANDS.doctor,    false), false),
               dark:  bridge('ink-doctor',      accented(qDark,  APP_BRANDS.doctor,    true),  true) },
  hospital:  { light: bridge('paper-hospital',  accented(qLight, APP_BRANDS.hospital,  false), false),
               dark:  bridge('ink-hospital',    accented(qDark,  APP_BRANDS.hospital,  true),  true) },
  ambulance: { light: bridge('paper-ambulance', accented(qLight, APP_BRANDS.ambulance, false), false),
               dark:  bridge('ink-ambulance',   accented(qDark,  APP_BRANDS.ambulance, true),  true) },
}

export function appPalettes(app: AppKey) { return APP_PALETTES[app] }

/**
 * The entry ground for one app. Only `bg` and `onLight` move; the whites and
 * alphas above them are measured against a mid-dark saturated ground and hold
 * on all four (the darkest, navy #03254C, only improves them).
 */
export function appEntry(app: AppKey): EntryTokens {
  const bg = APP_BRANDS[app].entry
  return { ...entry, bg, onLight: bg }
}

export const queuePalettes = { paper, ink, paperBreak, paperOff, inkBreak, inkOff } as const

/**
 * The palette an app should render in, given which half of the pair it is on
 * and what the person's duty state is.
 */
export function dutyPalette(mode: 'light' | 'dark', duty: DutyState, app: AppKey = 'patient') {
  // The break and off-duty washes are deliberately NOT accented: amber and
  // slate are the signal, and an app's own action colour showing through would
  // be the one thing that still looked live on a screen whose whole point is
  // that it is not.
  if (duty === 'on_break') return mode === 'dark' ? inkBreak : paperBreak
  if (duty === 'off_duty') return mode === 'dark' ? inkOff : paperOff
  return APP_PALETTES[app][mode]
}
