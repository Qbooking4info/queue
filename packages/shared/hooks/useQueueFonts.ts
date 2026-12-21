import { useEffect, useState } from 'react'
import { useFonts } from 'expo-font'
import { Platform } from 'react-native'
import * as SplashScreen from 'expo-splash-screen'
import { QUEUE_FONTS } from '../components/ui/Typography'

// Keep the native splash up until Plus Jakarta Sans is loaded, so the first frame
// is already in the brand font instead of flashing the system font.
SplashScreen.preventAutoHideAsync().catch(() => {})

/**
 * How long the brand font is allowed to hold the app up.
 *
 * On a device the faces are in the bundle and resolve in a frame or two, so this
 * never fires. On web they are fetched over the network, and `useFonts` waits on
 * fontfaceobserver's own 12-second timeout before it reports an error — during
 * which every app rendered `null`, which is a white screen for twelve seconds
 * and a permanent one whenever the font host is unreachable. Reported from a
 * browser as "the apps launched with blank white screen".
 *
 * The hook already said a font failure must never block the app. A twelve-second
 * hang is that same failure, just slower, so the wait is capped here instead.
 * 2.5s is long enough that a normal web load still arrives in the brand font,
 * and short enough that a bad connection costs a moment rather than the session.
 */
const FONT_DEADLINE_MS = 2_500

/**
 * True once the app may render.
 *
 * Three ways to become ready, in order of preference: the fonts loaded, the
 * loader reported an error, or the deadline passed. The third is the important
 * one — nothing about a font CDN should decide whether a Nigerian clinic can
 * open the queue.
 *
 * When the deadline wins, text renders in the platform fallback and swaps to
 * Plus Jakarta Sans by itself if the faces turn up later, because `loaded`
 * flipping re-renders the tree. A late swap is a small reflow; a blank screen is
 * an app that looks broken.
 */
export function useQueueFonts(): boolean {
  const [loaded, error] = useFonts(QUEUE_FONTS)
  const [deadlinePassed, setDeadlinePassed] = useState(false)

  useEffect(() => {
    // Only the web path can hang: on native the faces are local, and starting a
    // timer there would add a wake-up for no reason.
    if (Platform.OS !== 'web') return
    if (loaded || error) return
    const t = setTimeout(() => setDeadlinePassed(true), FONT_DEADLINE_MS)
    return () => clearTimeout(t)
  }, [loaded, error])

  const ready = loaded || !!error || deadlinePassed

  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}) }, [ready])
  return ready
}
