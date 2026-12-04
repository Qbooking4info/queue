import { useEffect, useState } from 'react'
import { View, ActivityIndicator } from 'react-native'

/**
 * What the app shows before it is allowed to render.
 *
 * All four apps used to `return null` while the brand font loaded, which is a
 * literal blank white page — indistinguishable from a crash, and reported as
 * exactly that. On a device it lasts a frame; on web it lasted until
 * fontfaceobserver gave up, and forever when the font host could not be reached.
 *
 * So: the brand ground colour immediately, and a spinner only once the wait has
 * gone on long enough to need explaining. Under ~450ms nothing but the
 * background appears, which reads as the app opening rather than as a flash of
 * loading furniture — a spinner that shows for 200ms is worse than no spinner.
 *
 * Deliberately free of ThemeContext: this renders ABOVE the provider, so it
 * cannot read a theme. The colours are the light palette's `bg` and `primary`
 * (theme/queueTokens.ts) written as literals, which is the one place in the app
 * where a hard-coded hex is correct rather than lazy. It cannot follow a dark
 * OS setting for the same reason, and a pale ground is the safer default: it
 * matches the splash screen the native side has just shown.
 */
const BRAND_BG = '#F3F2ED'       // qLight.bg
const BRAND_PRIMARY = '#0F766E'  // qLight.primary

export function AppLoading({ delayMs = 450 }: { delayMs?: number }) {
  const [showSpinner, setShowSpinner] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setShowSpinner(true), delayMs)
    return () => clearTimeout(t)
  }, [delayMs])

  return (
    <View
      style={{ flex: 1, backgroundColor: BRAND_BG, alignItems: 'center', justifyContent: 'center' }}
      // Named so a screen reader says something other than silence, and so a
      // test can assert the app is in its opening state rather than blank.
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Queue"
    >
      {showSpinner && <ActivityIndicator size="large" color={BRAND_PRIMARY} />}
    </View>
  )
}
