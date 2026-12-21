/**
 * IN USE AGAIN as of 2026-12-04, on the patient home screen.
 *
 * History, because it explains the shape. This was written to solve a real
 * problem -- on a scrolling page of white cards, the one thing most people open
 * the app for had no more presence than the hospital list below it -- by
 * inverting the whole tile onto the mark's dark teal. The 2026-11-30 handoff
 * replaced it with an ordinary white card plus a tinted strip (`QueueStrip` in
 * kit.tsx), and this file was marked SUPERSEDED but deliberately kept, on the
 * grounds that the inversion and the carousel were the only ones of their kind
 * in the kit and would be expensive to rebuild "if the dark tile comes back".
 * It came back: the appointment is the most important thing on the screen and
 * was not reading that way, and a single tile left no room for the other thing
 * a patient needs from that slot -- booking another visit.
 *
 * The one real objection in the supersede note was that the carousel "hid the
 * care plan on a second page nobody swiped to". That is answered not by
 * assuming people swipe but by not relying on it: the tile carries a "1 of 3"
 * badge so there is visible evidence of more, the dots below are real controls
 * rather than decoration, and -- the part that actually settles it -- every page
 * in the carousel still has its own route elsewhere on the screen. The care
 * plan remains in "For you" below. The carousel adds reach; it removes nothing.
 *
 * ── Original note ───────────────────────────────────────────────────────────
 *
 * The patient's priority tile, and the carousel it rides in.
 *
 * Why this exists as its own component rather than a `style` on Card: it
 * inverts. Every other surface in the kit draws near-black ink on white, reads
 * its colours from `theme.q`, and would be illegible on a saturated teal
 * ground -- Pill's flat tints, CardLabel's ink60 and CardAction's teal label
 * all disappear. Adding an `onDark` flag to nine components to serve one tile
 * would have spread the inversion across the whole kit; keeping it here keeps
 * it in one file, and the file is small because the tile is one shape.
 *
 * House rules this keeps from kit.tsx: no card inside a card (the divisions
 * here are hairlines, never nested surfaces), one pill, tabular figures, and
 * press feedback as a ground tint and nothing else.
 */
import { Children, useRef, useState, type ReactNode } from 'react'
import {
  View, Pressable, ScrollView, Animated,
  type StyleProp, type ViewStyle,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { priorityTile, type PriorityTokens } from '../../theme/queueTokens'
import { mono, NUMS } from './kit'

/** The tile's own inverted palette, chosen by which half of the pair we are on. */
export function usePriorityTokens(): PriorityTokens {
  const { theme: t } = useTheme()
  return priorityTile[t.isDark ? 'dark' : 'light']
}

/**
 * The initials disc at the head of the tile.
 *
 * kit's `Initials` cannot be reused here: it draws its letters in `q.ink`,
 * which on the light palette is near-black and illegible on this ground. Same
 * shape, inverted ink.
 */
export function PriorityAvatar({ name, size = 44 }: { name?: string | null; size?: number }) {
  const p = usePriorityTokens()
  const text = (name ?? '?').replace(/^Dr\.?\s*/i, '').split(/\s+/)
    .map(part => part[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, flexShrink: 0,
      backgroundColor: p.pillBg, borderWidth: 1, borderColor: p.line,
      alignItems: 'center', justifyContent: 'center',
    }}>
      <Text style={{ fontSize: Math.round(size * 0.34), fontWeight: '700', color: p.ink }}>{text}</Text>
    </View>
  )
}

export interface PriorityFigure {
  label: string
  value: string | number
  unit?: string
  note?: string
  /** The one figure the patient reads from across a waiting room. At most one. */
  hero?: boolean
  /** Drawn in the mint rather than the tile's ink. For the number that is
   *  someone else's -- "now serving" -- so it cannot be read as theirs. */
  accent?: boolean
}

export interface PriorityAction { label: string; onPress: () => void }

export function PriorityTile({
  label, badge, title, sub, leading, pill, meta, figures, note, noteIcon, actions,
  onPress, accessibilityLabel, style,
}: {
  /** The uppercase eyebrow naming what this tile is about right now. */
  label: string
  /** Top-right counter, e.g. "1 of 2" when the carousel has more pages. */
  badge?: string
  title: string
  sub?: string | null
  /** An avatar or glyph at the head of the title block. */
  leading?: ReactNode
  pill?: { label: string; urgent?: boolean }
  /** Monospaced facts under the title -- a day, a time, a reference. Falsy entries drop out. */
  meta?: (string | null | undefined | false)[]
  figures?: PriorityFigure[]
  note?: string | null
  noteIcon?: React.ComponentProps<typeof Ionicons>['name']
  actions?: PriorityAction[]
  onPress?: () => void
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const p = usePriorityTokens()
  const chips = (meta ?? []).filter(Boolean) as string[]
  const hero = figures?.find(f => f.hero)
  const rest = (figures ?? []).filter(f => !f.hero)

  const head = (
    <View style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{
          flex: 1, fontSize: 11.5, fontWeight: '700', letterSpacing: 0.58,
          textTransform: 'uppercase', color: p.accent,
        }}>
          {label}
        </Text>
        {!!badge && (
          <Text style={[{ fontSize: 11, color: p.ink60 }, mono('700'), NUMS]}>
            {badge}
          </Text>
        )}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {leading}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text numberOfLines={2} style={{
            fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.38, color: p.ink,
          }}>
            {title}
          </Text>
          {!!sub && (
            <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, color: p.ink70 }}>{sub}</Text>
          )}
        </View>
        {!!pill && (
          <View style={{
            backgroundColor: pill.urgent ? p.urgentBg : p.pillBg,
            paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7, flexShrink: 0,
          }}>
            <Text numberOfLines={1} style={{
              fontSize: 10.5, fontWeight: '700', letterSpacing: 0.42, textTransform: 'uppercase',
              color: pill.urgent ? p.urgentInk : p.pillInk,
            }}>
              {pill.label}
            </Text>
          </View>
        )}
      </View>

      {chips.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {chips.map((c, i) => (
            <Text key={i} style={[{
              ...mono('600'), fontSize: 12.5,
              color: i === 0 ? p.ink : p.ink60,
            }, NUMS]}>
              {c}
            </Text>
          ))}
        </View>
      )}
    </View>
  )

  return (
    <View style={[{
      backgroundColor: p.bg, borderRadius: 18, overflow: 'hidden', flex: 1,
      // No shadow: this would be the only shadow on the page, and the ground is
      // already doing the lifting. The edge stays flat on purpose.
    }, style]}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? [label, title, sub, pill?.label].filter(Boolean).join('. ')}
          style={({ pressed }) => pressed ? { backgroundColor: p.pressed } : null}>
          {head}
        </Pressable>
      ) : head}

      {(hero || rest.length > 0) && (
        <>
          <View style={{ height: 1, backgroundColor: p.line }} />
          <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
            {hero && (
              <View style={{ paddingHorizontal: 16, paddingVertical: 12, flexShrink: 0 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: p.ink60 }}>{hero.label}</Text>
                <Text accessibilityLiveRegion="polite" style={[{
                  fontSize: 46, lineHeight: 52, fontWeight: '800', letterSpacing: -1.8, color: p.ink,
                }, NUMS]}>
                  {hero.value}
                </Text>
                {!!hero.note && (
                  <Text style={{ fontSize: 11, lineHeight: 14, color: p.ink60 }}>{hero.note}</Text>
                )}
              </View>
            )}
            {rest.map((f, i) => (
              <View key={f.label} style={{
                flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 12,
                borderLeftWidth: i === 0 && !hero ? 0 : 1, borderLeftColor: p.line,
                justifyContent: 'center',
              }}>
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: p.ink60 }}>
                  {f.label}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 3 }}>
                  <Text numberOfLines={1} style={[{
                    fontSize: 21, fontWeight: '700', letterSpacing: -0.42,
                    color: f.accent ? p.accent : p.ink,
                  }, NUMS]}>
                    {f.value}
                  </Text>
                  {!!f.unit && (
                    <Text style={{ fontSize: 11, fontWeight: '600', color: p.ink60, marginLeft: 3 }}>{f.unit}</Text>
                  )}
                </View>
                {!!f.note && (
                  <Text numberOfLines={2} style={{ fontSize: 10.5, lineHeight: 13, color: p.ink60, marginTop: 2 }}>
                    {f.note}
                  </Text>
                )}
              </View>
            ))}
          </View>
        </>
      )}

      {!!note && (
        <>
          <View style={{ height: 1, backgroundColor: p.line }} />
          <View style={{ flexDirection: 'row', gap: 9, paddingHorizontal: 16, paddingVertical: 11 }}>
            <Ionicons name={noteIcon ?? 'information-circle-outline'} size={16} color={p.accent}
              style={{ marginTop: 1 }} />
            <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 17, color: p.ink70 }}>{note}</Text>
          </View>
        </>
      )}

      {!!actions?.length && (
        <>
          <View style={{ height: 1, backgroundColor: p.line }} />
          <View style={{ flexDirection: 'row' }}>
            {actions.map((a, i) => (
              <Pressable
                key={a.label}
                onPress={a.onPress}
                accessibilityRole="button"
                style={({ pressed }) => [
                  {
                    flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center',
                    borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: p.line,
                  },
                  pressed && { backgroundColor: p.pressed },
                ]}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '800', color: p.ink }}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  )
}

/**
 * The swipeable stack the tile sits in: the appointment first, then whatever
 * else the patient is in the middle of.
 *
 * Order is the whole point. People open this app because of a visit far more
 * often than because of a care plan, so the appointment is never anywhere but
 * page one -- the carousel exists to stop the second thing competing for that
 * slot, not to shuffle them.
 *
 * Paging is measured rather than read off Dimensions: this runs on web too,
 * where the window can be resized and a rotation is not the only way a width
 * changes. Until the first measurement lands, page one renders alone at full
 * width, which is what the patient would be looking at anyway -- so there is no
 * flash of a half-laid-out row.
 *
 * Height follows the page you are on. The first version let the horizontal
 * ScrollView stretch every page to the tallest of them, which is why
 * PriorityTile carries `flex: 1`. That kept the teal ground whole mid-swipe but
 * left the short page -- "Your next step", a title and one button -- sitting in
 * a tall slab of empty teal sized for the care plan behind it. So each page is
 * measured at its natural height and the container's height is interpolated
 * from the scroll offset, so it is exactly right at every point in the gesture
 * -- the taller page is never clipped on the way in, the shorter one never
 * leaves a gap on the way out, and no page is padded out to another's size.
 */
export function PriorityCarousel({ children, label = 'What you are in the middle of' }: {
  children: ReactNode
  label?: string
}) {
  const p = usePriorityTokens()
  const { theme: t } = useTheme()
  const pages = Children.toArray(children).filter(Boolean)
  const [w, setW] = useState(0)
  const [at, setAt] = useState(0)
  const [pageH, setPageH] = useState<Record<number, number>>({})
  const ref = useRef<ScrollView>(null)
  const x = useRef(new Animated.Value(0)).current

  const index = Math.min(at, Math.max(0, pages.length - 1))

  // Height is driven by the scroll offset rather than by the page that has
  // landed: interpolating between the measured heights means the container is
  // the right size at every point in the gesture, so the taller page is never
  // clipped on the way in and the shorter one never leaves a gap on the way
  // out. Height cannot run on the native driver, hence useNativeDriver: false.
  const heights = pages.map((_, i) => pageH[i])
  const allMeasured = w > 0 && heights.every(n => typeof n === 'number' && n > 0)
  const height = allMeasured
    ? x.interpolate({
        inputRange: pages.map((_, i) => i * w),
        outputRange: heights as number[],
        extrapolate: 'clamp',
      })
    : undefined

  if (pages.length === 0) return null
  if (pages.length === 1) return <View style={{ paddingHorizontal: 16 }}>{pages[0]}</View>

  return (
    <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))}>
      {w === 0 ? (
        <View style={{ paddingHorizontal: 16 }}>{pages[0]}</View>
      ) : (
        <Animated.View style={height ? { height } : undefined}>
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          // snapToInterval as well as pagingEnabled: paging alone does not snap
          // reliably on web, where this is an ordinary scroll container rather
          // than a native pager.
          snapToInterval={w}
          snapToAlignment="start"
          contentContainerStyle={{ alignItems: 'flex-start' }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
          disableIntervalMomentum
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={e => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
          // Momentum never fires for a slow drag-and-release, so without this
          // second source the dots would sit on page one while page two is on
          // screen -- a worse lie than having no dots.
          onScrollEndDrag={e => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
          scrollEventThrottle={16}
          accessibilityLabel={label}>
          {pages.map((page, i) => (
            <View
              key={i}
              style={{ width: w, paddingHorizontal: 16 }}
              onLayout={e => {
                // Natural height of this page, rounded so a sub-pixel layout
                // does not thrash state. `alignItems: 'flex-start'` on the
                // content container is what keeps this honest: without it the
                // ScrollView stretches every page to the tallest, each page
                // measures that height instead of its own, and the gap this
                // whole mechanism exists to remove comes straight back.
                const next = Math.round(e.nativeEvent.layout.height)
                setPageH(prev => (prev[i] === next || next === 0 ? prev : { ...prev, [i]: next }))
              }}>
              {page}
            </View>
          ))}
        </ScrollView>
        </Animated.View>
      )}

      {/* Only once the width is known. Before that there is no scroller to
          scroll, so a dot would be a control that silently does nothing and
          then disagrees with what is on screen. */}
      {w > 0 && (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: 10 }}>
        {pages.map((_, i) => (
          <Pressable
            key={i}
            onPress={() => { setAt(i); ref.current?.scrollTo({ x: i * w, animated: true }) }}
            accessibilityRole="button"
            accessibilityLabel={`Show ${i + 1} of ${pages.length}`}
            accessibilityState={{ selected: i === index }}
            hitSlop={10}>
            <View style={{
              width: i === index ? 18 : 6, height: 6, borderRadius: 3,
              // ink60, not the hairline token: a dot is a control the patient
              // has to be able to find, and `line` at 9% alpha is invisible
              // against the page ground it sits on.
              backgroundColor: i === index ? (t.isDark ? p.accent : t.q.primary) : t.q.ink60,
            }} />
          </Pressable>
        ))}
      </View>
      )}
    </View>
  )
}
