import { View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../../contexts/ThemeContext'
import type { MarkColors } from '../../theme/queueTokens'

/**
 * The Queue mark.
 *
 * A cross: one long horizontal arm -- the queue -- with a vertical bar across
 * it. Three dots sit on the arm. Two small ones to the left are the people
 * already waiting; the warm one at the crossing is you. That is the whole idea
 * of the company in one glyph, and it is why the dot is never any other
 * colour and nothing else in the system is allowed to be orange.
 *
 * Drawn with plain Views rather than loaded as an image, for two reasons.
 *
 * The first is that it has to re-colour. There are now four apps and two
 * themes, so eight variants -- plus a ninth for the mark drawn directly on an
 * accent ground. Nine PNGs would drift from the tokens within a release.
 *
 * The second is that `react-native-svg` is only installed in the patient and
 * doctor apps. Hospital and ambulance would need it added just to draw their
 * own logo, and a logo is not worth a native dependency when two rectangles
 * and three circles will do.
 *
 * Geometry is the 2026-12-14 handoff's icon SVG, in its viewBox units (0 0 120
 * 120), expressed as fractions of the box so the mark scales to any `size`:
 *
 *     arm (horizontal)   x 15  y 43  w 90  h 34   r 11
 *     bar (vertical)     x 43  y 14  w 34  h 92   r 11
 *     waiting            cx 23.5 / 33.5   cy 60   r 3.3 / 4
 *     you                cx 60  cy 60  r 8.5
 *
 * Unlike the previous mark there is no separate square at the crossing: the
 * bar is drawn over the arm in a lighter colour, and the dot sits on top of
 * both. The two reading as one plus-shaped blob is prevented by the arm being
 * a tint of the accent rather than the accent itself.
 */

const BOX = 120

/** Fraction of the box, so every value below is `size` times one of these. */
const G = {
  arm: { x: 15 / BOX, y: 43 / BOX, w: 90 / BOX, h: 34 / BOX, r: 11 / BOX },
  bar: { x: 43 / BOX, y: 14 / BOX, w: 34 / BOX, h: 92 / BOX, r: 11 / BOX },
  waiting: [
    { cx: 23.5 / BOX, cy: 60 / BOX, r: 3.3 / BOX, o: 0.5 },
    { cx: 33.5 / BOX, cy: 60 / BOX, r: 4 / BOX, o: 1 },
  ],
  you: { cx: 60 / BOX, cy: 60 / BOX, r: 8.5 / BOX },
}

export const QUEUE_TAGLINE = 'Better Access. Healthier Tomorrow.'

export function QueueMark({
  size = 56,
  white,
  onAccent,
  style,
}: {
  size?: number
  /**
   * Render the mark in flat white, for a photographic or unknown ground.
   *
   * Everything goes white, so the mark becomes a plain silhouette -- a
   * white-on-white centre would read as a hole. That loses the dot, which is
   * the point of the mark, so prefer `onAccent` or the themed mark wherever
   * the ground is known.
   */
  white?: boolean
  /** Drawn directly on this app's own accent ground: white bar, pale arm. */
  onAccent?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { mode, brand } = useTheme()
  const c: MarkColors = white
    ? { arm: '#FFFFFF', bar: '#FFFFFF', queued: '#FFFFFF', you: '#FFFFFF' }
    : onAccent
      ? brand.mark.onAccent
      : mode === 'dark' ? brand.mark.dark : brand.mark.light

  const px = (f: number) => size * f

  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityRole="image"
      accessibilityLabel={brand.name}
    >
      {/* The queue */}
      <View style={{
        position: 'absolute',
        left: px(G.arm.x), top: px(G.arm.y), width: px(G.arm.w), height: px(G.arm.h),
        borderRadius: px(G.arm.r), backgroundColor: c.arm,
      }} />
      {/* The people already waiting. Drawn before the bar, like the SVG, so the
          nearer one tucks under it rather than floating over the crossing. */}
      {G.waiting.map((d, i) => (
        <View key={i} style={{
          position: 'absolute',
          left: px(d.cx - d.r), top: px(d.cy - d.r),
          width: px(d.r * 2), height: px(d.r * 2), borderRadius: px(d.r),
          backgroundColor: c.queued, opacity: white ? 1 : d.o,
        }} />
      ))}
      {/* The bar across the queue */}
      <View style={{
        position: 'absolute',
        left: px(G.bar.x), top: px(G.bar.y), width: px(G.bar.w), height: px(G.bar.h),
        borderRadius: px(G.bar.r), backgroundColor: c.bar,
      }} />
      {/* You. The one warm colour in the system, and never themed. */}
      <View style={{
        position: 'absolute',
        left: px(G.you.cx - G.you.r), top: px(G.you.cy - G.you.r),
        width: px(G.you.r * 2), height: px(G.you.r * 2), borderRadius: px(G.you.r),
        backgroundColor: c.you,
      }} />
    </View>
  )
}
