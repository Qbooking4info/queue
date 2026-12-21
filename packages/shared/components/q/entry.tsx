/**
 * The front door: splash, sign in, create account.
 *
 * These three screens are solid teal in both themes, which is the only place
 * the design ignores the viewer's preference. The reasoning is in the `entry`
 * block of theme/queueTokens.ts; the short version is that they are the only
 * screens shown before the app knows who it is talking to, so they should look
 * the same on every phone.
 *
 * Everything here reads from `entry`, never from `q`. On the light palette
 * `q.ink` is near-black and would disappear into this ground.
 */
import type { ReactNode } from 'react'
import { View, Pressable, type StyleProp, type ViewStyle } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from '../ui/Typography'
import { QueueMark, QUEUE_TAGLINE } from '../ui/QueueMark'
import { PinnedLightTheme, useTheme } from '../../contexts/ThemeContext'
import { entry } from '../../theme/queueTokens'

/**
 * The teal ground.
 *
 * Takes the status bar itself rather than leaving it to the screen: the bar sits
 * directly on the teal here with no app bar under it, so light glyphs are the
 * only legible option, and a screen that forgot to say so would draw dark ones
 * on dark teal.
 *
 * `expo-status-bar` rather than React Native's StatusBar, per the SDK 56 docs
 * ("provides defaults that work better for Expo users"), and with no
 * backgroundColor or translucent props: expo-status-bar does not accept them,
 * and React Native deprecated both for Android edge-to-edge. Nothing is lost,
 * because the teal behind the bar is painted by this View, which runs the full
 * height of the screen -- the safe-area inset below only insets the content.
 */
export function EntryScreen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const insets = useSafeAreaInsets()
  // The ground is this app's accent, not one shared teal: the four front doors
  // are teal, navy, jade and crimson. Everything drawn on top of it -- the
  // whites, the alphas, the outline -- is unchanged, because all four grounds
  // are saturated and mid-dark or darker.
  const { entry: e, app } = useTheme()
  return (
    <View style={[{ flex: 1, backgroundColor: e.bg }, style]}>
      <StatusBar style="light" />
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {children}
      </View>
    </View>
  )
}

/**
 * The mark on a white tile.
 *
 * The tile is not decoration. The mark's vertical bar is #0E766D in its light
 * variant, which is exactly this screen's ground -- drawn straight onto the
 * teal, that bar vanishes and the mark reads as a floating dash and a dot. The
 * white tile gives it the pale ground its colours were chosen for.
 *
 * Padding and radius scale with the mark so it holds its proportions at any
 * size; the ratios are the handoff's own (14/76 and 26/76 on sign in, 20/120
 * and 36/120 on the splash, which agree to within a pixel).
 *
 * The shadow is a deep teal rather than black: a black shadow on a saturated
 * teal ground greys it, and the tile looks dirty rather than lifted.
 */
export function MarkTile({ size = 76 }: { size?: number }) {
  const pad = Math.round(size * 0.18)
  return (
    <View
      style={{
        padding: pad,
        borderRadius: Math.round(size * 0.33),
        backgroundColor: entry.card,
        shadowColor: '#002824',
        shadowOpacity: 0.28,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: 8 },
        elevation: 8,
      }}>
      <QueueMark size={size} />
    </View>
  )
}

/**
 * Mark, wordmark and one line of copy, centred on the teal.
 *
 * The mark is the coloured one, not `white`: the white variant flattens the
 * crossing and the dot into one silhouette, and the dot is the whole idea of
 * the mark. It gets its own pale ground from `MarkTile` instead.
 */
export function EntryHeader({
  tagline,
  markSize = 76,
  compact,
}: {
  tagline?: string
  markSize?: number
  /** Tightens the vertical rhythm when a tall form shares the screen. */
  compact?: boolean
}) {
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 24, paddingBottom: compact ? 22 : 30, gap: compact ? 10 : 14 }}>
      <MarkTile size={markSize} />
      <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '800', letterSpacing: -1, color: entry.text }}>
        Queue
      </Text>
      <Text style={{ fontSize: 14, lineHeight: 20, color: entry.textMuted, textAlign: 'center', maxWidth: 300 }}>
        {tagline ?? QUEUE_TAGLINE}
      </Text>
    </View>
  )
}

/**
 * The white card that holds a form on the teal.
 *
 * Its children render under `PinnedLightTheme`, so `Field`, `PasswordInput`,
 * `Btn` and the rest draw their ordinary light-palette colours and do not each
 * need to know they are on a white card inside a teal screen. Without it, a
 * phone set to dark would show white text on this white card.
 *
 * 20px radius is the handoff's, a step up from the 16 of an ordinary card --
 * this one is a sheet the form sits in, not a row container.
 */
export function EntryCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { app } = useTheme()
  return (
    <View
      style={[{
        alignSelf: 'center', width: '100%', maxWidth: 354,
        backgroundColor: entry.card, borderRadius: 20,
        paddingVertical: 12, overflow: 'hidden',
      }, style]}>
      {/* The card is white in every app, but the controls inside it are not:
          a Sign in button on the doctor's card is navy. */}
      <PinnedLightTheme app={app}>{children}</PinnedLightTheme>
    </View>
  )
}

/**
 * The "New to Queue? Create an account" line under the card.
 *
 * Sits on the teal, so it cannot use `Btn` -- a ghost button would draw its
 * label in `q.primary`, which is this very teal. The action is a plain white
 * underlined word instead, which is also the clearer affordance on a
 * saturated ground where a borderless button reads as static text.
 */
export function EntryFooterLink({
  prompt, cta, onPress,
}: { prompt: string; cta: string; onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline', flexWrap: 'wrap', paddingTop: 18, paddingHorizontal: 20 }}>
      <Text style={{ fontSize: 13.5, color: entry.textMuted }}>{prompt} </Text>
      <Text
        accessibilityRole="button"
        onPress={onPress}
        style={{ fontSize: 13.5, fontWeight: '700', color: entry.text, textDecorationLine: 'underline' }}>
        {cta}
      </Text>
    </View>
  )
}

/**
 * A secondary action drawn straight on the teal -- "Unlock with fingerprint".
 *
 * Bordered with `entry.outline` (3.54:1) rather than `entry.line`, because this
 * is a control a finger aims at and its edge has to clear the 3:1 for non-text
 * contrast. `entry.line` is the decorative hairline and is far too faint here.
 */
export function EntryGhostBtn({
  label, onPress, icon,
}: { label: string; onPress: () => void; icon?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: entry.outline,
        paddingHorizontal: 16,
      }, pressed && { backgroundColor: entry.field }]}>
      {icon}
      <Text style={{ fontSize: 14.5, fontWeight: '700', color: entry.text }}>{label}</Text>
    </Pressable>
  )
}
