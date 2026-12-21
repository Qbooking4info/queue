/**
 * The v4 patient-app component kit, built to the measurements in the design
 * handoff (queue-patient-handoff/patient/light/*.html) rather than to a
 * description of it. Where a number here looks arbitrary -- 56px rows, a 36px
 * icon chip, 11.5px uppercase labels, a 60% journey rail -- it was read off the
 * handoff markup, so change it in the handoff first.
 *
 * Why a new kit instead of restyling components/ui/v3.tsx: v3.tsx is on screen
 * in the doctor, hospital and ambulance apps too, and those are redesigned
 * later. This kit renders from `theme.q` (the handoff's own token names), so the
 * same components will serve those apps when their turn comes.
 *
 * House rules this kit enforces so screens cannot forget them:
 *  - One status pill per row, flat tint, no ring.
 *  - Hairlines between rows; no card inside a card.
 *  - Every number a patient compares (queue position, money, times, IDs) is
 *    tabular. A queue number that shifts width as it ticks reads as a glitch.
 *  - Press feedback is scale 0.97 and nothing else. Rows a patient taps 40+
 *    times in a sitting get no transition at all.
 */
import { Children, forwardRef, useState, type ReactNode } from 'react'
import {
  View, Pressable, ScrollView, StyleSheet, Platform, ActivityIndicator, Modal, Image,
  useWindowDimensions,
  type ViewStyle, type TextStyle, type StyleProp,
} from 'react-native'
import { useKeyboardHeight } from '../../lib/useKeyboardHeight'
import { Ionicons } from '@expo/vector-icons'
import { Text, TextInput } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// ── type ──────────────────────────────────────────────────────────────────────

/**
 * JetBrains Mono -- the handoff's figure face, for every number the eye has to
 * compare down a column: queue positions, wait times, bed counts, prices,
 * reference codes, timestamps.
 *
 * Loaded in three weights (see QUEUE_FONTS in components/ui/Typography.tsx).
 * A custom font file carries ONE weight, so the weight has to pick the family
 * rather than being applied on top of it -- the same rule Typography follows
 * for Plus Jakarta Sans. Setting `fontWeight: '700'` on the Regular face gives
 * you Android's synthetic bold, which smears the stems and, worse, is not
 * guaranteed to keep the advance width that this face was chosen for.
 *
 * On web the family name is followed by the real fallback stack, because there
 * the faces are fetched over the network and may never arrive (useQueueFonts
 * gives up after 2.5s rather than hold the app). Falling back to the browser's
 * default sans would lose the fixed advance; this falls back to a mono.
 */
const MONO_STACK = Platform.OS === 'web' ? ',"JetBrains Mono",ui-monospace,"Roboto Mono",monospace' : ''

const MONO_FAMILY: Record<string, string> = {
  '400': 'JetBrainsMono_400Regular', normal: 'JetBrainsMono_400Regular',
  '500': 'JetBrainsMono_400Regular',
  '600': 'JetBrainsMono_600SemiBold',
  '700': 'JetBrainsMono_700Bold', bold: 'JetBrainsMono_700Bold',
  '800': 'JetBrainsMono_700Bold', '900': 'JetBrainsMono_700Bold',
}

/** The mono family for one weight. */
export function monoFamily(weight: TextStyle['fontWeight'] = '400'): string {
  return (MONO_FAMILY[String(weight)] ?? MONO_FAMILY['400']) + MONO_STACK
}

/**
 * Family + weight for a monospaced run. Use this rather than `fontFamily: MONO`
 * beside a `fontWeight`, which fake-bolds on Android.
 */
export function mono(weight: TextStyle['fontWeight'] = '400'): TextStyle {
  // No `fontWeight` in the result, on any platform: the family already IS the
  // weight, and asking for 700 on top of a 700 face is what produces synthetic
  // bold -- in the browser as much as on Android, since each face is registered
  // under its own name at normal weight. Typography does the same for the body
  // face, for the same reason.
  return { fontFamily: monoFamily(weight), fontWeight: 'normal' }
}

/** The regular face. Kept for call sites that set no weight of their own. */
export const MONO = monoFamily('400')

/** Tabular figures. Applied to every compared number in this kit. */
export const NUMS = { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] }

export const NAIRA = '₦'

/**
 * Draws the naira sign in the body face instead of the mono face.
 *
 * Reported from a phone: prices in the patient app showed a box where the ₦
 * should be. The cause is glyph coverage, not encoding. Every price in this app
 * is a <Mono>, which sets fontFamily to the platform's monospace face -- Roboto
 * Mono on Android, Menlo on iOS -- and neither carries U+20A6, so the device
 * draws tofu. React Native does not fall back per-glyph inside a styled run.
 *
 * Plus Jakarta Sans, the face every other word in the app is set in, does carry
 * it (verified against the cmap of each bundled .ttf). So the symbol is drawn
 * there and only the digits stay monospaced. That costs nothing in alignment:
 * the tabular advance has to hold for the digits that change, and the symbol is
 * a fixed prefix on every row it appears in.
 *
 * Leaving fontFamily off the nested Text is what hands it to Plus Jakarta Sans
 * -- Typography's Text supplies the family for the weight only when the style
 * does not already name one.
 */
function nairaInBodyFace(children: ReactNode, weight: TextStyle['fontWeight']): ReactNode {
  return Children.map(children, (child, ci) => {
    if (typeof child !== 'string' || !child.includes(NAIRA)) return child
    const out: ReactNode[] = []
    child.split(NAIRA).forEach((part, i) => {
      if (i > 0) out.push(<Text key={`${ci}-n${i}`} style={{ fontWeight: weight }}>{NAIRA}</Text>)
      if (part) out.push(part)
    })
    return out
  })
}

/** Monospaced, tabular. For IDs, reference codes, clock times and counters. */
export function Mono({ children, size = 13, color, weight = '600', style }: {
  children: ReactNode
  size?: number
  color?: string
  weight?: TextStyle['fontWeight']
  style?: StyleProp<TextStyle>
}) {
  const { theme: t } = useTheme()
  return (
    <Text style={[{ fontSize: size, color: color ?? t.q.ink }, mono(weight), NUMS, style]}>
      {nairaInBodyFace(children, weight)}
    </Text>
  )
}

// ── structure ─────────────────────────────────────────────────────────────────

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { theme: t } = useTheme()
  return <View style={[{ flex: 1, backgroundColor: t.q.bg }, style]}>{children}</View>
}

/**
 * The two header registers in the handoff.
 *  - large: a 28px/800 page title on the canvas (Home, Appointments, Profile).
 *  - compact: a 44px back target, a centred 16px title with a mono subtitle
 *    under it (every pushed screen).
 */
export function AppBar({ title, sub, onBack, right, large, children }: {
  title?: string
  sub?: string
  onBack?: () => void
  right?: ReactNode
  large?: boolean
  children?: ReactNode
}) {
  const { theme: t, duty, dutyThemed } = useTheme()
  const insets = useSafeAreaInsets()
  // While a duty banner is on screen it has already paid the status-bar inset,
  // and claiming it again here would push every header down by a second notch.
  const bannerAbove = dutyThemed && duty !== 'on_duty'
  return (
    <View style={{ backgroundColor: t.q.bg, paddingTop: bannerAbove ? 0 : insets.top }}>
      {large ? (
        <View>
          {/* A large header on a pushed screen still needs its way back, which
              the title row has no room for. */}
          {!!onBack && (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 6 }}>
              <IconBtn name="chevron-back" label="Back" onPress={onBack} />
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, paddingTop: onBack ? 2 : 8, paddingBottom: 14, gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 28, lineHeight: 33, fontWeight: '800', letterSpacing: -0.7, color: t.q.ink }}>
                {title}
              </Text>
              {/* The sub line is where the count, or the filter in force, is
                  said -- dropping it on the large variant lost real information. */}
              {!!sub && (
                <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, color: t.q.ink60, marginTop: 4 }}>
                  {sub}
                </Text>
              )}
            </View>
            {right}
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 6, gap: 4 }}>
          {onBack ? <IconBtn name="chevron-back" label="Back" onPress={onBack} /> : <View style={{ width: 44 }} />}
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            {!!title && (
              <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', letterSpacing: -0.16, color: t.q.ink, maxWidth: 230 }}>
                {title}
              </Text>
            )}
            {!!sub && <Mono size={10.5} color={t.q.ink60} weight="400">{sub}</Mono>}
          </View>
          {right ?? <View style={{ width: 44 }} />}
        </View>
      )}
      {children}
    </View>
  )
}

/** A 44px round tap target. The handoff's minimum, and the minimum anywhere. */
export function IconBtn({ name, label, onPress, color, size = 21, badge }: {
  name: React.ComponentProps<typeof Ionicons>['name']
  label: string
  onPress?: () => void
  color?: string
  size?: number
  badge?: boolean
}) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [
        { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
        pressed && { transform: [{ scale: t.brand.motion.pressScale }] },
      ]}>
      <Ionicons name={name} size={size} color={color ?? t.q.ink} />
      {badge && (
        <View style={{ position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: t.q.redFill, borderWidth: 1.5, borderColor: t.q.bg }} />
      )}
    </Pressable>
  )
}

/**
 * The handoff's card: a white surface, 16px radius, one hairline border and a
 * shadow so slight it reads as a lifted edge rather than a float. Rows go
 * inside it edge to edge, which is why it clips its children.
 */
export function Card({ children, style, pad }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: boolean }) {
  const { theme: t } = useTheme()
  return (
    <View style={[
      {
        marginHorizontal: 16, backgroundColor: t.q.surface, borderWidth: 1, borderColor: t.q.line,
        borderRadius: 16, overflow: 'hidden',
      },
      // The handoff's shadow is a light-mode device; on the dark palette the
      // same shadow is invisible and the elevation only muddies the surface.
      !t.isDark && { shadowColor: '#0B1114', shadowOpacity: 0.05, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
      pad && { padding: 14 },
      style,
    ]}>
      {children}
    </View>
  )
}

/**
 * The small label at the top of a card -- "Upcoming appointment".
 *
 * Sentence case, not uppercase. The handoff retired the micro-caps label it
 * used to open every card with: uppercase at 11.5px forces the reader to
 * decode letter shapes they have no word-shape for, and a screen with six of
 * them reads as six warnings. The one place uppercase survives is the status
 * pill, where the all-caps form is doing real work -- it is what separates a
 * state ("CONFIRMED") from content at a glance.
 */
export function CardLabel({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { theme: t } = useTheme()
  return (
    <Text style={[{ fontSize: 11.5, fontWeight: '700', letterSpacing: 0.58, textTransform: 'uppercase', color: t.q.ink60 }, style]}>
      {children}
    </Text>
  )
}

/**
 * The heading between card groups on a scrolling page.
 *
 * Two registers, and which one a screen gets is not a matter of taste -- the
 * handoff draws both and is consistent about where. Counted across all 176
 * screen files in the 2026-11-30 handoff:
 *
 *   12px / 700 / uppercase / 0.06em / ink60   266 headings, all four apps
 *   15px / 700 / sentence / -0.01em / ink      24 headings, 7 patient screens
 *
 * The micro-caps default is the clinical register: a doctor scanning a queue
 * or a front desk working a list wants the heading to divide the page and then
 * get out of the way, so the rows -- the data -- stay the loudest thing on it.
 * That is the right call for the three staff apps and for most of the patient
 * app too (Appointments, Care plans, Medical history, Prescriptions, Wallet,
 * even the SOS triage questions all use it).
 *
 * `calm` is the other register, and the handoff spends it in exactly one
 * place: the seven screens where a patient is being walked through a decision
 * or reassured -- Home, the four booking steps, Live queue and Confirmation.
 * There the heading IS the thing you read first ("Who is this for?", "Pick a
 * day", "Where you are in line"), so it gets promoted to 15px sentence case in
 * full ink.
 *
 * An earlier pass of mine made 15px the default. That was wrong in 266 places
 * and right in 24: it read as a redesign of the staff apps that the handoff
 * never asked for, and it cost the doctor and front-desk screens the density
 * their job depends on.
 *
 * 18px of side padding rather than the row's 14, so the heading sits just
 * outside the card edge it labels instead of lining up with the card's text.
 */
export function SectionHead({ title, action, onAction, calm, meta }: {
  title: string
  action?: string
  onAction?: () => void
  /** The patient-flow register: 15px sentence case in full ink. See above. */
  calm?: boolean
  /**
   * A figure that counts what is in the section below -- "6 waiting", "11".
   * Tabular, muted, and NOT pressable, which is what separates it from
   * `action`: the staff screens carry a lot of these headings and turning
   * every count into a teal link would mean five live links per page, none of
   * which goes anywhere a doctor wants to go mid-clinic. A heading that needs
   * both gives up the figure; the count is already in the rows.
   */
  meta?: string
}) {
  const { theme: t } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 8 }}>
      <Text style={calm
        ? { flex: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }
        : { flex: 1, fontSize: 12, fontWeight: '700', letterSpacing: 0.72, textTransform: 'uppercase', color: t.q.ink60 }}>
        {title}
      </Text>
      {!!meta && !action && <Mono size={11.5} weight="700" color={t.q.ink60}>{meta}</Mono>}
      {!!action && (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={10}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: t.q.primary }}>{action}</Text>
        </Pressable>
      )}
    </View>
  )
}

/** The hairline between rows. Indented to the text, not the card edge. */
export function Hair({ inset = 14 }: { inset?: number }) {
  const { theme: t } = useTheme()
  return <View style={{ height: 1, backgroundColor: t.q.line, marginLeft: inset }} />
}

// ── rows ──────────────────────────────────────────────────────────────────────

/**
 * Re-exported, not declared: the canonical list lives in lib/appointmentPill.ts
 * because the pill vocabulary is decided there and that module has to stay
 * free of react-native to be testable. Two copies of this union drifted once
 * already.
 */
export type { PillTone } from '../../lib/appointmentPill'
import type { PillTone } from '../../lib/appointmentPill'

/**
 * One status pill per row. `solid` is the attention register the handoff uses
 * for the two states that need the patient to act ("Pay to hold",
 * "Emergency"); everything else is a flat tint. There is no bordered variant
 * on purpose.
 */
export function Pill({ label, tone = 'neutral', solid, onTint }: {
  label: string
  tone?: PillTone
  solid?: boolean
  /** Set when the pill sits on a tinted row. A teal pill's own ground IS the
   *  tint, so without this the pill disappears into the row and only the word
   *  is left -- visible in the handoff's own Appointments screen. */
  onTint?: boolean
}) {
  const { theme: t } = useTheme()
  const q = t.q
  const flat: Record<PillTone, [string, string]> = {
    teal: [q.sel, q.primary],
    green: [q.greenBg, q.green],
    amber: [q.amberBg, q.amber],
    red: [q.redBg, q.red],
    blue: [q.blueBg, q.blue],
    plum: [q.plumBg, q.plum],
    neutral: [q.muted, q.ink70],
  }
  // On a solid fill the label has to be the opposite ink, not the tone colour.
  const filled: Record<PillTone, [string, string]> = {
    teal: [q.primary, q.onPrimary],
    green: [q.greenFill, t.isDark ? '#04231A' : '#043325'],
    amber: [q.amberFill, '#1C1204'],
    red: [q.redFill, '#FFFFFF'],
    blue: [q.blueFill, '#FFFFFF'],
    plum: [q.plumFill, '#FFFFFF'],
    neutral: [q.ink70, q.surface],
  }
  let [bg, fg] = solid ? filled[tone] : flat[tone]
  if (onTint && !solid && tone === 'teal') bg = q.surface
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, flexShrink: 0 }}>
      <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '700', letterSpacing: 0.42, textTransform: 'uppercase', color: fg }}>
        {label}
      </Text>
    </View>
  )
}

/** The 36px tinted icon chip at the head of a row. */
export function RowIcon({ name, tone }: { name: React.ComponentProps<typeof Ionicons>['name']; tone?: PillTone }) {
  const { theme: t } = useTheme()
  const q = t.q
  const map: Record<PillTone, [string, string]> = {
    teal: [q.sel, q.primary],
    green: [q.greenBg, q.green],
    amber: [q.amberBg, q.amber],
    red: [q.redBg, q.red],
    blue: [q.blueBg, q.blue],
    plum: [q.plumBg, q.plum],
    neutral: [q.muted, q.ink70],
  }
  const [bg, fg] = map[tone ?? 'teal']
  return (
    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={18} color={fg} />
    </View>
  )
}

/**
 * The list row, used for everything from a hospital to a lab result. 56px is
 * the handoff's minimum; `compact` (46px) is the queue list, where the number
 * carries the row and a shorter rhythm lets more of the queue fit on screen.
 */
export function Row({
  icon, iconTone, leading, number, title, sub, pill, pillTone, pillSolid, right,
  chevron, onPress, tint, compact, titleColor, subColor, dim,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name']
  iconTone?: PillTone
  leading?: ReactNode
  number?: string | number
  title: string
  sub?: string | null
  pill?: string
  pillTone?: PillTone
  pillSolid?: boolean
  right?: ReactNode
  chevron?: boolean
  onPress?: () => void
  tint?: boolean
  compact?: boolean
  titleColor?: string
  subColor?: string
  /** A row that has already happened -- greyed, not hidden. */
  dim?: boolean
}) {
  const { theme: t } = useTheme()
  const body = (
    <>
      {number != null && (
        <Text style={[{ width: 30, flexShrink: 0, fontSize: 18, fontWeight: '700', letterSpacing: -0.36, color: dim ? t.q.ink60 : t.q.ink }, NUMS]}>
          {number}
        </Text>
      )}
      {!!icon && <RowIcon name={icon} tone={iconTone} />}
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '600', letterSpacing: -0.14, color: titleColor ?? (dim ? t.q.ink60 : t.q.ink) }}>
          {title}
        </Text>
        {!!sub && <Text numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 16, color: subColor ?? t.q.ink60 }}>{sub}</Text>}
      </View>
      {!!pill && <Pill label={pill} tone={pillTone} solid={pillSolid} onTint={tint} />}
      {right}
      {chevron && <Ionicons name="chevron-forward" size={18} color={t.q.ink60} />}
    </>
  )
  const style: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: compact ? 46 : 56,
    backgroundColor: tint ? t.q.sel : 'transparent',
  }
  if (!onPress) return <View style={style}>{body}</View>
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [style, pressed && { backgroundColor: tint ? t.q.sel : t.q.muted }]}>
      {body}
    </Pressable>
  )
}

/** A label/value line inside a card -- "Hospital · Lagos Island General". */
export function DetailRow({ label, value, mono, last }: {
  label: string
  value: ReactNode
  mono?: boolean
  last?: boolean
}) {
  const { theme: t } = useTheme()
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 44, paddingVertical: 8 }}>
        <Text style={{ width: 92, flexShrink: 0, fontSize: 12.5, color: t.q.ink60 }}>{label}</Text>
        {typeof value === 'string'
          ? mono
            ? <Mono size={13} style={{ flex: 1 }}>{value}</Mono>
            : <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: t.q.ink }}>{value}</Text>
          : <View style={{ flex: 1 }}>{value}</View>}
      </View>
      {!last && <Hair />}
    </>
  )
}

// ── figures ───────────────────────────────────────────────────────────────────

/** The oversized number a patient reads across a waiting room. */
export function BigFigure({ label, value, color }: { label: string; value: string | number; color?: string }) {
  const { theme: t } = useTheme()
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '600', color: t.q.ink60 }}>{label}</Text>
      <Text style={[{ fontSize: 72, lineHeight: 76, fontWeight: '800', letterSpacing: -2.9, color: color ?? t.q.ink }, NUMS]}>
        {value}
      </Text>
    </View>
  )
}

/** One cell of the divided three-up figure strip. */
export function Stat({ label, value, unit, note, last, tone, onPress }: {
  label: string
  value: string | number
  unit?: string
  note?: string
  last?: boolean
  /** Colours the figure when it is the one that needs acting on. Used sparingly:
   *  a strip where every number is coloured says nothing. */
  tone?: PillTone
  onPress?: () => void
}) {
  const { theme: t } = useTheme()
  const q = t.q
  const ink = tone === 'red' ? q.red : tone === 'amber' ? q.amber
    : tone === 'green' ? q.green : tone === 'teal' ? q.primary : q.ink
  const Box: any = onPress ? Pressable : View
  return (
    <Box
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `${label}: ${value}${note ? '. ' + note : ''}` : undefined}
      style={{ flex: 1, minWidth: 0, padding: 12, borderRightWidth: last ? 0 : 1, borderRightColor: t.q.line }}>
      <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: t.q.ink60 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 4 }}>
        <Text style={[{ fontSize: 22, fontWeight: '700', letterSpacing: -0.44, color: ink }, NUMS]}>{value}</Text>
        {!!unit && <Text style={{ fontSize: 11, fontWeight: '600', color: t.q.ink60, marginLeft: 3 }}>{unit}</Text>}
      </View>
      {!!note && <Text style={{ fontSize: 11, lineHeight: 14, color: t.q.ink60, marginTop: 3 }}>{note}</Text>}
    </Box>
  )
}

/**
 * The working day as one bar: when it opened, where "now" is, when it closes.
 *
 * Staff screens open on a question the clock answers -- how much of the day is
 * left to get through the queue -- and a bar answers it faster than two times
 * and some arithmetic. Outside opening hours the fill pins to the end rather
 * than running past it, because a 140%-full bar reads as a rendering fault.
 */
export function DayBar({ opensAt, closesAt, now = new Date(), label = 'Today', right, overMinutes }: {
  /** "08:00" */
  opensAt: string
  /** "18:00" */
  closesAt: string
  now?: Date
  label?: string
  right?: ReactNode
  /**
   * Minutes the session is projected to run past its closing time, drawn as an
   * amber "+25 over" beside that closing time.
   *
   * This is a projection, not a measurement, so it belongs next to the figure
   * it contradicts rather than anywhere it could be mistaken for the clock.
   * Pass null or 0 and nothing is drawn -- a session running to time should say
   * nothing at all, not "+0 over".
   */
  overMinutes?: number | null
}) {
  const { theme: t } = useTheme()
  const mins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number)
    return (h || 0) * 60 + (m || 0)
  }
  const open = mins(opensAt)
  const close = mins(closesAt)
  const nowMins = now.getHours() * 60 + now.getMinutes()
  const span = Math.max(1, close - open)
  const pct = Math.max(0, Math.min(100, ((nowMins - open) / span) * 100))
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: t.q.surface, borderWidth: 1, borderColor: t.q.line, borderRadius: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <CardLabel>{label}</CardLabel>
        {right ?? <Text style={[{ fontSize: 12, fontWeight: '700', color: t.q.ink }, NUMS]}>Now {clock}</Text>}
      </View>
      <View
        accessibilityLabel={`Open ${opensAt} to ${closesAt}, now ${clock}`
          + (overMinutes != null && overMinutes > 0 ? `, running about ${overMinutes} minutes over` : "")}
        style={{ height: 6, borderRadius: 3, backgroundColor: t.q.muted, marginTop: 10, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, borderRadius: 3, backgroundColor: t.q.primary }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 }}>
        <Mono size={10.5} color={t.q.ink60} weight="400">{opensAt}</Mono>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          {overMinutes != null && overMinutes > 0 && (
            <Text style={{ fontSize: 11, fontWeight: '700', color: t.q.amber }}>+{overMinutes} over</Text>
          )}
          <Mono size={10.5} color={t.q.ink60} weight="400">{closesAt}</Mono>
        </View>
      </View>
    </View>
  )
}

export function StatStrip({ children, flat }: {
  children: ReactNode
  /**
   * Drops the card chrome so the strip can sit INSIDE a card -- same reason
   * <Journey> has one. Without it, a <Card><StatStrip/></Card> draws a bordered
   * tile inset 16px (Card carries marginHorizontal) inside another bordered
   * tile: a card in a card, which is out of vocabulary and reads as a layout
   * bug. Thirteen screens were doing exactly that.
   */
  flat?: boolean
}) {
  const row = <View style={{ flexDirection: 'row' }}>{children}</View>
  return flat ? row : <Card>{row}</Card>
}

// ── the journey ───────────────────────────────────────────────────────────────

/**
 * "Your visit" -- the one component that answers the question every waiting
 * patient actually has, which is not "what number am I" but "what happens
 * next". The rail is drawn between the first and last dot centres (hence the
 * half-step inset), and the live step is a larger dot with a halo so it is
 * findable without reading the labels.
 *
 * `blockingIndex` marks a step the patient is stuck at rather than progressing
 * through -- a booking waiting on the hospital's decision sits at "Approved"
 * and goes no further. It is drawn in amber, because painting it teal would say
 * the step is done.
 */
export function Journey({ steps, activeIndex, blockingIndex, label = 'Your visit', flat }: {
  steps: string[]
  activeIndex: number
  blockingIndex?: number
  /** "Your visit" to the patient; "This visit" on the doctor's consult screen. */
  label?: string
  /** Drops the card chrome so the bar can sit INSIDE a card -- the operator's
   *  call list puts one per call, and a card inside a card is out of vocabulary. */
  flat?: boolean
}) {
  const { theme: t } = useTheme()
  const n = steps.length
  const inset = n > 1 ? 50 / n : 0 // half a step, as a percentage of the row
  const span = n > 1 ? (Math.max(0, Math.min(activeIndex, n - 1)) / (n - 1)) * 100 : 0
  const blocked = blockingIndex != null
  return (
    <View style={flat
      ? { paddingHorizontal: 14, paddingVertical: 12 }
      : { marginHorizontal: 16, marginBottom: 14, padding: 12, backgroundColor: t.q.surface, borderWidth: 1, borderColor: t.q.line, borderRadius: 16 }}>
      <CardLabel>{label}</CardLabel>
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <View style={{ position: 'absolute', top: 5, left: `${inset}%`, right: `${inset}%`, height: 2, borderRadius: 1, backgroundColor: t.q.line }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${span}%`, backgroundColor: blocked ? t.q.amberFill : t.q.primary }} />
        </View>
        {steps.map((s, i) => {
          const done = i < activeIndex
          const here = i === activeIndex
          const stop = i === blockingIndex
          const fill = stop ? t.q.amberFill : done || here ? t.q.primary : t.q.surface
          return (
            <View key={s} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 7 }}>
              <View style={[
                { width: 12, height: 12, borderRadius: 6, backgroundColor: fill },
                !done && !here && !stop && { borderWidth: 2, borderColor: t.q.line },
                (here || stop) && {
                  width: 16, height: 16, borderRadius: 8, marginTop: -2,
                  // The halo. A ring drawn as a border would eat into the dot.
                  shadowColor: stop ? t.q.amberFill : t.q.primary,
                  shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 0 },
                  elevation: 3,
                },
              ]} />
              <Text numberOfLines={2} style={{ fontSize: 10.5, lineHeight: 12, fontWeight: here || stop ? '700' : '600', color: here || stop ? t.q.ink : t.q.ink60, textAlign: 'center' }}>
                {s}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

// ── controls ──────────────────────────────────────────────────────────────────

export type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export function Btn({ label, onPress, variant = 'primary', icon, loading, disabled, grow, small, style }: {
  label: string
  onPress?: () => void
  variant?: BtnVariant
  icon?: React.ComponentProps<typeof Ionicons>['name']
  loading?: boolean
  disabled?: boolean
  grow?: boolean
  small?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { theme: t } = useTheme()
  const q = t.q
  const skin: Record<BtnVariant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: q.primary, fg: q.onPrimary },
    secondary: { bg: 'transparent', fg: q.ink, border: q.line },
    ghost: { bg: 'transparent', fg: q.primary },
    danger: { bg: q.redFill, fg: '#FFFFFF' },
  }
  const s = skin[variant]
  const off = disabled || loading
  return (
    <Pressable
      onPress={off ? undefined : onPress} accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }} accessibilityLabel={label}
      style={({ pressed }) => [
        {
          minHeight: small ? 40 : 50,
          paddingHorizontal: 18,
          borderRadius: small ? 999 : 16,
          backgroundColor: s.bg,
          borderWidth: s.border ? 1.5 : 0,
          borderColor: s.border,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
          flexGrow: grow ? 1 : 0, flexShrink: 1,
          opacity: off ? 0.5 : 1,
        },
        pressed && !off && { transform: [{ scale: t.brand.motion.pressScale }] },
        style,
      ]}>
      {loading ? <ActivityIndicator color={s.fg} /> : (
        <>
          {!!icon && <Ionicons name={icon} size={small ? 17 : 18} color={s.fg} />}
          <Text numberOfLines={1} style={{ fontSize: small ? 14.5 : 15, fontWeight: variant === 'primary' ? '800' : '700', letterSpacing: -0.15, color: s.fg }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  )
}

/** The pair of flat actions along the bottom edge of a card. */
export function CardActions({ children }: { children: ReactNode }) {
  const { theme: t } = useTheme()
  return <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.q.line }}>{children}</View>
}

export function CardAction({ label, onPress, first }: { label: string; onPress?: () => void; first?: boolean }) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [
        { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderLeftWidth: first ? 0 : 1, borderLeftColor: t.q.line },
        pressed && { backgroundColor: t.q.muted },
      ]}>
      <Text style={{ fontSize: 14, fontWeight: '700', color: t.q.primary }}>{label}</Text>
    </Pressable>
  )
}

/**
 * A pickable option drawn as its own bordered card.
 *
 * The handoff uses this on 25 screens -- the kind of care to book, the type of
 * caregiver, a triage level, a payment method -- wherever a choice is between
 * a handful of things that each need a line of explanation. It is deliberately
 * not `Row` inside one `Card`: rows in a shared container read as a list to
 * scroll, and these are alternatives to weigh. Separate cards with their own
 * edges say "pick one of these" without a word of instruction.
 *
 * Selection moves both the ground and the border, not just one. A tint alone is
 * easy to miss on a bright screen outdoors, and a border alone disappears for
 * anyone who cannot separate teal from grey at 1px. `aria-selected` carries it
 * for a screen reader, which is the only channel that works regardless.
 *
 * `meta` is right-aligned and capped narrow because it holds a price, and a
 * price that grows into the title's line pushes the title into an ellipsis --
 * the title is what the choice is, so it wins the space.
 */
export function ChoiceCard({
  icon, iconTone, title, sub, meta, selected, onPress, disabled,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name']
  iconTone?: PillTone
  title: string
  sub?: string
  /** A price or other short qualifier, right-aligned. */
  meta?: string
  selected?: boolean
  onPress?: () => void
  disabled?: boolean
}) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityLabel={[title, sub, meta].filter(Boolean).join('. ')}
      style={({ pressed }) => [{
        flexDirection: 'row', alignItems: 'center', gap: 12,
        minHeight: 60, paddingHorizontal: 12, paddingVertical: 10,
        borderRadius: 14, borderWidth: 1,
        backgroundColor: selected ? t.q.selSolid : t.q.surface,
        borderColor: selected ? t.q.primary : t.q.line,
        opacity: disabled ? 0.5 : 1,
      }, pressed && !disabled && { transform: [{ scale: t.brand.motion.pressScale }] }]}>
      {!!icon && <RowIcon name={icon} tone={iconTone} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }}>
          {title}
        </Text>
        {!!sub && <Text style={{ fontSize: 12.5, lineHeight: 16, color: t.q.ink60 }}>{sub}</Text>}
      </View>
      {!!meta && (
        <Text style={{ flexShrink: 0, maxWidth: 84, textAlign: 'right', fontSize: 11.5, lineHeight: 14, fontWeight: '700', color: t.q.ink70 }}>
          {meta}
        </Text>
      )}
    </Pressable>
  )
}

/**
 * The monospaced facts line on a visit card -- day, arrival window, booking
 * reference.
 *
 * Monospaced and tabular because these three are read, compared and read aloud
 * at a front desk. A reference in a proportional face has to be spelled out
 * character by character; in mono it can be read in groups. The last item is
 * dimmed: the reference matters at the desk, not while scanning the card.
 *
 * Empty items are dropped rather than rendered as gaps, so a booking with no
 * window yet does not leave a hole where a time should be.
 */
export function VisitMeta({ items }: { items: (string | null | undefined)[] }) {
  const { theme: t } = useTheme()
  const shown = items.filter(Boolean) as string[]
  if (shown.length === 0) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 }}>
      {shown.map((item, i) => {
        const last = i === shown.length - 1 && shown.length > 1
        return (
          <Mono key={item + i} size={13} weight={last ? '400' : '600'} color={last ? t.q.ink60 : t.q.ink}>
            {item}
          </Mono>
        )
      })}
    </View>
  )
}

/**
 * The tinted strip across a visit card that carries the live queue.
 *
 * This is the handoff's answer to a problem the dark-teal priority tile was
 * also trying to solve: on a scrolling page of white cards, the one thing most
 * people opened the app for had no more presence than the hospital list below
 * it. Inverting the whole card to dark teal fixed that but cost a lot -- it
 * made the busiest card the heaviest object on the page, and every status
 * colour inside it needed an inverted twin.
 *
 * A tinted strip inside an ordinary white card is the cheaper answer: the card
 * still reads as a card, and the two numbers that change get the only coloured
 * ground on the screen. `selSolid` rather than `sel`, because this sits on
 * `surface` and the alpha version would come out a different shade here than
 * it does over `bg`.
 *
 * `you` and `nowServing` are deliberately separate props rather than a figures
 * array: there are exactly two numbers, they never mean anything else, and
 * "now serving" is the one that is allowed to be absent -- between patients
 * there is genuinely no number, and showing the last one would imply someone
 * is still in the room.
 */
export function QueueStrip({
  you, nowServing, note, onPress,
}: {
  you: string | number
  /** Null means nobody is in the room right now -- rendered as an em dash. */
  nowServing?: string | number | null
  /** The queue in words: "3 ahead · 40-55 min". */
  note?: string
  onPress?: () => void
}) {
  const { theme: t } = useTheme()
  const figure = (label: string, value: string | number, color: string) => (
    <View style={{ gap: 1 }}>
      <Text style={{ fontSize: 11, color: t.q.onSel }}>{label}</Text>
      <Text style={[NUMS, { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color }]}>{value}</Text>
    </View>
  )
  const body = (
    <>
      {figure('You', you, t.q.ink)}
      {figure('Now serving', nowServing ?? '—', t.q.primary)}
      {!!note && <Text style={{ flex: 1, fontSize: 13, lineHeight: 17, color: t.q.ink70 }}>{note}</Text>}
      {!!onPress && <Ionicons name="chevron-forward" size={18} color={t.q.primary} />}
    </>
  )
  const style: ViewStyle = {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: t.q.selSolid,
  }
  if (!onPress) return <View style={style}>{body}</View>
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`You are number ${you}. Now serving ${nowServing ?? 'nobody'}.${note ? ' ' + note : ''}`}
      style={({ pressed }) => [style, pressed && { opacity: 0.85 }]}>
      {body}
    </Pressable>
  )
}

/** The persistent action bar at the bottom of a task screen. */
export function BottomBar({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  const { theme: t } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{
      backgroundColor: t.q.surface,
      borderTopWidth: 1,
      borderTopColor: t.q.line,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 14 + insets.bottom,
      gap: 10,
    }}>
      {!!meta && <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', paddingHorizontal: 4 }}>{meta}</View>}
      <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>
    </View>
  )
}

/**
 * A sheet that rises from the bottom edge to inspect or act on one row.
 *
 * The phone form of the slide-over drawer the hospital surfaces use on the web
 * dashboard, and it exists for the same reason: a list of bookings is a working
 * table, and opening one must not throw away the operator's place in it, their
 * scroll position or their filter. A pushed screen does all three.
 *
 * The backdrop and the hardware back button both dismiss. Content scrolls, so a
 * sheet with many actions stays reachable on a short screen, and the bottom
 * inset is honoured so the last action is never under the home indicator.
 *
 * ── The keyboard ───────────────────────────────────────────────────────────
 *
 * This sheet is anchored to the bottom of the screen, which is exactly where
 * the keyboard appears -- so every sheet with a text field in it was being
 * covered by the keyboard, in all four apps. Reported from the patient app
 * while entering a blood-pressure reading: the field was behind the keypad and
 * the number could not be seen while it was typed.
 *
 * Handled with explicit Keyboard listeners rather than KeyboardAvoidingView.
 * Inside a `transparent` + `statusBarTranslucent` Modal, Android does not
 * resize the window, so KeyboardAvoidingView has nothing to react to and
 * behaves differently from the same component on a plain screen. Listening for
 * the height and lifting the sheet by it works identically on both platforms
 * and inside the Modal.
 *
 * `maxHeight` shrinks to what is left above the keyboard, so the sheet's own
 * ScrollView takes over rather than the content being pushed off the top.
 */
export function Sheet({ title, sub, onClose, children }: {
  title: string
  sub?: string | null
  onClose: () => void
  children: ReactNode
}) {
  const { theme: t } = useTheme()
  const insets = useSafeAreaInsets()
  const { height: screenH } = useWindowDimensions()
  const kb = useKeyboardHeight()
  const up = kb > 0
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(11,17,20,0.45)' }}>
        {/* Tapping away closes. Rendered as a sibling that fills the space above
            the sheet rather than wrapping it, so a tap inside the sheet cannot
            bubble out and dismiss the thing the operator is using. */}
        <Pressable
          onPress={onClose} accessibilityLabel="Close" accessibilityRole="button"
          style={{ flex: 1 }} />
        <View style={{
          backgroundColor: t.q.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTopWidth: 1,
          borderColor: t.q.line,
          // Lifted clear of the keyboard, and capped to the space that leaves.
          // The 24 is breathing room so the sheet's last control is not flush
          // against the top of the keyboard.
          maxHeight: up ? Math.max(200, screenH - kb - 24) : '86%',
          marginBottom: up ? kb : 0,
          // The home-indicator inset is the keyboard's problem once it is up:
          // the keyboard covers that area, so paying it twice leaves a gap.
          paddingBottom: up ? 10 : insets.bottom,
        }}>
          <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 4 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.q.line }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={2} style={{ fontSize: 18, fontWeight: '700', letterSpacing: -0.27, color: t.q.ink }}>
                {title}
              </Text>
              {!!sub && <Text style={{ fontSize: 12.5, lineHeight: 17, color: t.q.ink60 }}>{sub}</Text>}
            </View>
            <IconBtn name="close" label="Close" onPress={onClose} size={22} />
          </View>
          <Hair inset={0} />
          {/* keyboardShouldPersistTaps: without it, the first tap on a button
              while the keyboard is open is swallowed dismissing the keyboard,
              so every save in a sheet with a field needed two taps. */}
          <ScrollView
            contentContainerStyle={{ paddingBottom: 14 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

/** Segmented control. White thumb on a recessed tray, as in the handoff. */
export function Seg<T extends string>({ options, value, onChange, filled }: {
  options: { key: T; label: string }[]
  value: T
  onChange: (v: T) => void
  /**
   * Fills the selected segment with the action colour instead of lifting a
   * neutral thumb. For a control whose value IS a state the person is in --
   * on duty, on a break -- rather than a filter over a list: the filled segment
   * reads as the state being asserted, and it carries the duty colour, so the
   * control agrees with the screen around it.
   */
  filled?: boolean
}) {
  const { theme: t } = useTheme()
  return (
    <View style={{
      flexDirection: 'row', gap: 2, padding: 3, marginHorizontal: 16, marginTop: 10, marginBottom: 4, borderRadius: 12,
      // The tray must sit BELOW the thumb in both palettes. In light that is
      // muted under a white thumb; in dark, surface is darker than muted, so
      // reusing the light pairing made the selected segment look recessed --
      // the opposite of what it means.
      backgroundColor: t.isDark ? t.q.field : t.q.muted,
    }}>
      {options.map(o => {
        const on = o.key === value
        return (
          <Pressable
            key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[
              { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9,
                backgroundColor: on ? (filled ? t.q.primary : t.isDark ? t.q.elev : t.q.surface) : 'transparent' },
              // No lift on a filled segment: the colour already carries it, and
              // a shadow under a saturated pill only muddies its edge.
              on && !filled && !t.isDark && { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
            ]}>
            <Text numberOfLines={1} style={{
              fontSize: 13, fontWeight: filled && on ? '700' : '600',
              color: on ? (filled ? t.q.onPrimary : t.q.ink) : t.q.ink60,
            }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Filter chip. Scrolls horizontally in a row above a result list. */
export function Chip({ label, on, onPress, icon }: {
  label: string
  on?: boolean
  onPress?: () => void
  icon?: React.ComponentProps<typeof Ionicons>['name']
}) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [
        {
          minHeight: 36, paddingHorizontal: 14, borderRadius: 999,
          flexDirection: 'row', alignItems: 'center', gap: 6,
          backgroundColor: on ? t.q.sel : t.q.surface,
          borderWidth: 1, borderColor: on ? t.q.primary : t.q.line,
        },
        pressed && { transform: [{ scale: t.brand.motion.pressScale }] },
      ]}>
      {!!icon && <Ionicons name={icon} size={14} color={on ? t.q.primary : t.q.ink60} />}
      <Text style={{ fontSize: 13, fontWeight: '600', color: on ? t.q.primary : t.q.ink70 }}>{label}</Text>
    </Pressable>
  )
}

/** A tinted advisory. Never used for anything the patient must tap. */
export function Notice({ children, tone = 'amber', icon }: {
  children: ReactNode
  tone?: PillTone
  icon?: React.ComponentProps<typeof Ionicons>['name']
}) {
  const { theme: t } = useTheme()
  const q = t.q
  const map: Record<PillTone, [string, string]> = {
    teal: [q.sel, q.primary],
    green: [q.greenBg, q.green],
    amber: [q.amberBg, q.amber],
    red: [q.redBg, q.red],
    blue: [q.blueBg, q.blue],
    plum: [q.plumBg, q.plum],
    neutral: [q.muted, q.ink70],
  }
  const [bg, fg] = map[tone]
  const fallback = tone === 'red' ? 'alert-circle' : tone === 'green' ? 'checkmark-circle' : 'information-circle'
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: bg, borderRadius: 14 }}>
      <Ionicons name={icon ?? (fallback as React.ComponentProps<typeof Ionicons>['name'])} size={18} color={fg} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: t.q.ink }}>{children}</Text>
    </View>
  )
}

/** Search field. The handoff puts one at the top of Home and every find screen. */
export const SearchField = forwardRef<React.ComponentRef<typeof TextInput>, {
  value?: string
  onChangeText?: (v: string) => void
  placeholder: string
  onPress?: () => void
  autoFocus?: boolean
  onSubmitEditing?: () => void
}>(function SearchField({ value, onChangeText, placeholder, onPress, autoFocus, onSubmitEditing }, ref) {
  const { theme: t } = useTheme()
  const inner = (
    <View
      // When the whole field is a navigation target, the input inside must not
      // take focus -- otherwise the keyboard opens on a field that cannot search.
      pointerEvents={onPress ? 'none' : 'auto'}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14,
        height: 46, borderRadius: 14, backgroundColor: t.q.field, borderWidth: 1, borderColor: t.q.line,
      }}>
      <Ionicons name="search" size={18} color={t.q.ink60} />
      <TextInput
        ref={ref} value={value} onChangeText={onChangeText} placeholder={placeholder}
        placeholderTextColor={t.q.ink60} autoFocus={autoFocus} onSubmitEditing={onSubmitEditing}
        returnKeyType="search" accessibilityLabel={placeholder}
        style={{ flex: 1, minWidth: 0, fontSize: 15, color: t.q.ink, padding: 0 }}
      />
    </View>
  )
  if (!onPress) return <View style={{ marginHorizontal: 16, marginTop: 10, marginBottom: 6 }}>{inner}</View>
  return (
    <Pressable onPress={onPress} accessibilityRole="search" accessibilityLabel={placeholder} style={{ marginHorizontal: 16, marginTop: 10, marginBottom: 6 }}>
      {inner}
    </Pressable>
  )
})

/** Labelled text field. */
export function Field({ label, hint, error, ...input }: {
  label: string
  hint?: string
  error?: string | null
} & React.ComponentProps<typeof TextInput>) {
  const { theme: t } = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 12.5, fontWeight: '600', color: t.q.ink70 }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.q.ink60} accessibilityLabel={label}
        {...input}
        style={[
          {
            minHeight: 48, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14,
            backgroundColor: t.q.field, borderWidth: 1, borderColor: error ? t.q.redFill : t.q.line,
            fontSize: 15, color: t.q.ink,
          },
          input.style,
        ]}
      />
      {!!(error ?? hint) && <Text style={{ fontSize: 12, color: error ? t.q.red : t.q.ink60 }}>{error ?? hint}</Text>}
    </View>
  )
}

/**
 * A scroll body with the handoff's bottom breathing room, which also gets out
 * of the keyboard's way.
 *
 * Why the padding rather than KeyboardAvoidingView: Android is edge-to-edge
 * from SDK 54 on, so `adjustResize` in the manifest no longer shrinks the
 * window -- the app keeps its full height and the keyboard is simply drawn over
 * the bottom of it. Anything within a keyboard's height of the bottom was
 * therefore unreachable: not merely hidden, but impossible to scroll to,
 * because the content ended where the keyboard began. Growing the scroll
 * content by the keyboard's height gives every field somewhere to scroll to.
 *
 * Android only, deliberately. On iOS the screens that need it already wrap this
 * in a KeyboardAvoidingView with `behavior="padding"`, and paying for the
 * keyboard twice would leave a gap the size of the keyboard under the last
 * field. Those wrappers pass `behavior={undefined}` on Android, where
 * KeyboardAvoidingView then does nothing at all -- which is the gap this fills.
 *
 * `keyboardShouldPersistTaps` is on by default for the same reason the Sheet
 * sets it: without it the first tap on a button while the keyboard is open is
 * swallowed dismissing the keyboard, so every save needed two taps. Callers can
 * still override either, and their own contentContainerStyle is merged, not
 * replaced.
 */
export function Body({ children, contentContainerStyle, ...rest }: React.ComponentProps<typeof ScrollView>) {
  const kb = useKeyboardHeight()
  const lift = Platform.OS === 'android' ? kb : 0
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
      {...rest}
      contentContainerStyle={[{ paddingBottom: 28 + lift }, contentContainerStyle]}>
      {children}
    </ScrollView>
  )
}

/**
 * A dropdown sized to sit beside a text field -- a number box and its unit,
 * "30" and "days".
 *
 * Not Seg and not Chips: four units side by side at this width either truncate
 * or wrap onto a second line, and both read as a mistake next to a 70px number
 * box. A dropdown also keeps the control one line tall however many units get
 * added later.
 *
 * The options open in a Sheet rather than a popover because there is no
 * reliable anchored-popover primitive on both platforms here, and a four-row
 * sheet is faster to hit on a phone than an anchored menu is anyway.
 */
export function InlineSelect<T extends string>({ label, value, options, onChange, title, minWidth = 118 }: {
  /** The field label above the control, matching Field's. */
  label?: string
  value: T
  options: { key: T; label: string }[]
  onChange: (v: T) => void
  /** The sheet's heading. Defaults to the label. */
  title?: string
  minWidth?: number
}) {
  const { theme: t } = useTheme()
  const [open, setOpen] = useState(false)
  const current = options.find(o => o.key === value)
  return (
    <View style={{ gap: 6 }}>
      {!!label && <Text style={{ fontSize: 12.5, fontWeight: '600', color: t.q.ink70 }}>{label}</Text>}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? title ?? 'Choose'}: ${current?.label ?? 'choose'}`}
        style={({ pressed }) => ({
          minWidth, minHeight: 48, paddingHorizontal: 14, borderRadius: 14,
          flexDirection: 'row', alignItems: 'center', gap: 8,
          backgroundColor: pressed ? t.q.muted : t.q.field, borderWidth: 1, borderColor: t.q.line,
        })}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: current ? t.q.ink : t.q.ink60 }}>
          {current?.label ?? 'Choose'}
        </Text>
        <Ionicons name="chevron-down" size={16} color={t.q.ink60} />
      </Pressable>
      {open && (
        <Sheet title={title ?? label ?? 'Choose'} onClose={() => setOpen(false)}>
          {options.map((o, i) => (
            <View key={o.key}>
              {i > 0 && <Hair />}
              <Pressable
                onPress={() => { onChange(o.key); setOpen(false) }}
                accessibilityRole="button" accessibilityState={{ selected: o.key === value }}
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingHorizontal: 16, paddingVertical: 13,
                  backgroundColor: pressed ? t.q.field : 'transparent',
                })}>
                <Text style={{ flex: 1, fontSize: 15, fontWeight: o.key === value ? '700' : '500', color: t.q.ink }}>
                  {o.label}
                </Text>
                {o.key === value && <Ionicons name="checkmark" size={18} color={t.q.primary} />}
              </Pressable>
            </View>
          ))}
        </Sheet>
      )}
    </View>
  )
}

/**
 * A section that folds away, with the SectionHead's own typography so an open
 * one is indistinguishable from a heading that never folded.
 *
 * Controlled, not self-managing: a screen with several of these usually wants
 * to open one and close the rest, or to open whichever section the thing it
 * just saved went into, and a component holding its own boolean cannot be told
 * either of those things.
 *
 * `meta` carries what is inside -- "3 drugs", "2 tests" -- because that is the
 * one thing a closed section has to keep saying. A fold that hides the count as
 * well as the rows only tells the reader that they have to open it to find out,
 * which is worse than no fold.
 */
export function Collapse({ title, meta, open, onToggle, calm, children }: {
  title: string
  meta?: string
  open: boolean
  onToggle: () => void
  /** The patient-flow register, as on SectionHead. */
  calm?: boolean
  children: ReactNode
}) {
  const { theme: t } = useTheme()
  return (
    <View>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${meta ? `, ${meta}` : ''}`}
        hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 8 }}>
        <Text style={calm
          ? { flex: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.15, color: t.q.ink }
          : { flex: 1, fontSize: 12, fontWeight: '700', letterSpacing: 0.72, textTransform: 'uppercase', color: t.q.ink60 }}>
          {title}
        </Text>
        {!!meta && <Mono size={11.5} weight="700" color={t.q.ink60}>{meta}</Mono>}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={t.q.ink60} />
      </Pressable>
      {open && children}
    </View>
  )
}

/** Avatar-style initials disc. The handoff tints it per person, not per brand. */
export function Initials({ name, size = 44, tint, uri }: {
  name?: string | null
  size?: number
  tint?: string
  /**
   * An uploaded photo. It wins over the letters: people upload a picture so it
   * gets shown, and a face identifies someone far faster than two letters do.
   * Initials remain the fallback for an account that has no photo yet.
   */
  uri?: string | null
}) {
  const { theme: t } = useTheme()
  const text = (name ?? '?').replace(/^Dr\.?\s*/i, '').split(/\s+/).map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'
  const base = tint ?? '#475569'
  // A photo that fails to load (expired signed URL, no network) falls back to
  // the letters rather than leaving an empty circle.
  const [broken, setBroken] = useState(false)
  const showPhoto = !!uri && !broken
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: `${base}22`, borderWidth: 1, borderColor: `${base}55`,
      alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    }}>
      {showPhoto ? (
        <Image source={{ uri: uri! }} onError={() => setBroken(true)}
          style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={{ fontSize: Math.round(size * 0.34), fontWeight: '700', color: t.q.ink }}>{text}</Text>
      )}
    </View>
  )
}

/** Empty state. The handoff gives every list one, with the reason, not a shrug. */
export function Empty({ title, body, action, onAction, icon }: {
  title: string
  body?: string
  action?: string
  onAction?: () => void
  icon?: React.ComponentProps<typeof Ionicons>['name']
}) {
  const { theme: t } = useTheme()
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 32, paddingVertical: 36, gap: 8 }}>
      {!!icon && <Ionicons name={icon} size={28} color={t.q.ink60} style={{ marginBottom: 4 }} />}
      <Text style={{ fontSize: 15, fontWeight: '700', color: t.q.ink, textAlign: 'center' }}>{title}</Text>
      {!!body && <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60, textAlign: 'center' }}>{body}</Text>}
      {!!action && <Btn label={action} variant="secondary" small onPress={onAction} style={{ marginTop: 8 }} />}
    </View>
  )
}

export const qs = StyleSheet.create({
  /** Money, totals and anything a patient will check against a receipt. */
  naira: mono('700'),
})
