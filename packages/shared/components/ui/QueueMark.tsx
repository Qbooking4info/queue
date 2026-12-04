import { View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../../contexts/ThemeContext'
import { brand } from '../../theme/queueTokens'

/**
 * The Queue mark.
 *
 * A plus sign built from two overlapping rounded bars, with a dot at the
 * crossing: the person whose turn it is. Drawn with plain Views rather than
 * loaded as an image, for two reasons.
 *
 * The first is that it has to re-colour. The handoff ships the mark in two
 * palettes -- deeper teals on a light ground, brighter on a dark one -- so the
 * mark holds the same visual weight in both themes. Two PNGs could do that, but
 * then the mark is a pair of raster files that drift from the tokens, and the
 * duty palettes (amber on break, slate off duty) have no variant at all.
 *
 * The second is that `react-native-svg` is only installed in the patient and
 * doctor apps. Hospital and ambulance would need it added just to draw their
 * own logo, and a logo is not worth a native dependency when three rectangles
 * and a circle will do.
 *
 * Geometry is the handoff's logo.svg, in its viewBox units (14 8 196 196),
 * expressed as fractions of the box so the mark scales to any `size`:
 *
 *     bar (horizontal)  x 6   y 64  w 184  h 68   r 28
 *     bar (vertical)    x 63  y 6   w 70   h 184  r 28
 *     crossing          x 63  y 64  w 70   h 68   square
 *     dot             cx 97.5 cy 98  r 16
 *
 * The crossing is a third, square rectangle painted on top of the other two,
 * which is how the SVG does it. Drawing only two bars and letting them overlap
 * would give the intersection whichever bar was painted last, and the mark
 * would lose the darker centre that makes it read as two crossing bars rather
 * than a plus-shaped blob.
 */

const BOX = 196

/** Fraction of the box, so every value below is `size` times one of these. */
const G = {
  h:     { x: 6 / BOX,    y: 64 / BOX,   w: 184 / BOX, h: 68 / BOX,  r: 28 / BOX },
  v:     { x: 63 / BOX,   y: 6 / BOX,    w: 70 / BOX,  h: 184 / BOX, r: 28 / BOX },
  cross: { x: 63 / BOX,   y: 64 / BOX,   w: 70 / BOX,  h: 68 / BOX },
  dot:   { cx: 97.5 / BOX, cy: 98 / BOX, r: 16 / BOX },
}

export const QUEUE_TAGLINE = 'Better Access. Healthier Tomorrow.'

export function QueueMark({
  size = 56,
  white,
  style,
}: {
  size?: number
  /**
   * Render the mark in flat white, for a saturated or photographic ground.
   *
   * The crossing and the dot go to white too, so the mark becomes a plain
   * silhouette -- a white-on-white centre would read as a hole. That loses the
   * dot, which is the point of the mark, so prefer the coloured mark wherever
   * the ground allows it. The teal entry screens use the coloured one.
   */
  white?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { mode } = useTheme()
  const c = white
    ? { h: '#FFFFFF', v: '#FFFFFF', cross: '#FFFFFF', you: '#FFFFFF' }
    : { ...(mode === 'dark' ? brand.logo.dark : brand.logo.light), you: brand.logo.you }

  const px = (f: number) => size * f

  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessibilityRole="image"
      accessibilityLabel="Queue"
    >
      {/* Horizontal bar */}
      <View style={{
        position: 'absolute',
        left: px(G.h.x), top: px(G.h.y), width: px(G.h.w), height: px(G.h.h),
        borderRadius: px(G.h.r), backgroundColor: c.h,
      }} />
      {/* Vertical bar */}
      <View style={{
        position: 'absolute',
        left: px(G.v.x), top: px(G.v.y), width: px(G.v.w), height: px(G.v.h),
        borderRadius: px(G.v.r), backgroundColor: c.v,
      }} />
      {/* The crossing, painted over both bars. Square by design. */}
      <View style={{
        position: 'absolute',
        left: px(G.cross.x), top: px(G.cross.y), width: px(G.cross.w), height: px(G.cross.h),
        backgroundColor: c.cross,
      }} />
      {/* You. The one warm colour in the system, and never themed. */}
      <View style={{
        position: 'absolute',
        left: px(G.dot.cx - G.dot.r), top: px(G.dot.cy - G.dot.r),
        width: px(G.dot.r * 2), height: px(G.dot.r * 2),
        borderRadius: px(G.dot.r), backgroundColor: c.you,
      }} />
    </View>
  )
}
