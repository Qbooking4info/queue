import { View, Pressable, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { dutyBanner } from '../../theme/queueTokens'
import { haptics } from '../../lib/haptics'

/**
 * The bar that sits above everything while someone is not taking patients.
 *
 * It exists because the palette alone is ambiguous: a warm screen says
 * "something is different", not "your queue is held and nobody is being sent to
 * you". The bar says it in words, carries the one action that ends the state,
 * and is the only place in the app where a duty colour is used at full strength.
 *
 * Mount it above the navigator, not inside a screen, so it cannot be navigated
 * away from. AppBar checks the same context flag and gives up its status-bar
 * inset to this.
 */
export function DutyBanner({ since, onEnd, busy, label }: {
  /** When the current state began, as a wall clock the person can match to their own. */
  since?: string | null
  /** Ends the state. Omitted while the app is still finding out what the state is. */
  onEnd?: () => void
  busy?: boolean
  /** Overrides the second line, e.g. a crew unit's call sign. */
  label?: string
}) {
  const { theme: t, duty, mode } = useTheme()
  const insets = useSafeAreaInsets()
  if (duty === 'on_duty') return null

  const c = dutyBanner[mode === 'dark' ? 'dark' : 'light'][duty]
  const onBreak = duty === 'on_break'

  return (
    <View style={{ backgroundColor: c.bg, paddingTop: insets.top }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingLeft: 14, paddingRight: 8, paddingVertical: 8, minHeight: 44,
      }}>
        <Ionicons name={onBreak ? 'pause-circle' : 'power'} size={16} color={c.ink} />
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: c.ink }}>
            {onBreak ? 'On break' : 'Off duty'}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: c.ink, opacity: 0.85 }}>
            {label ?? (onBreak
              ? (since ? `since ${since} · queue held` : 'queue held')
              : 'not receiving patients')}
          </Text>
        </View>
        {!!onEnd && (
          <Pressable
            onPress={() => { haptics.tap(); onEnd() }}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={onBreak ? 'End break' : 'Go on duty'}
            hitSlop={6}
            style={({ pressed }) => ({
              backgroundColor: c.pill,
              paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
              opacity: busy ? 0.6 : pressed ? 0.85 : 1,
              minWidth: 84, alignItems: 'center', justifyContent: 'center',
            })}>
            {busy
              ? <ActivityIndicator size="small" color={c.onPill} />
              : <Text style={{ fontSize: 12.5, fontWeight: '800', color: c.onPill }}>
                  {onBreak ? 'End break' : 'Go on duty'}
                </Text>}
          </Pressable>
        )}
      </View>
      {/* A hairline in the duty colour's own shade, so the bar reads as one
          object with the header below it rather than a floating strip. */}
      <View style={{ height: 1, backgroundColor: t.q.line }} />
    </View>
  )
}
