import { useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'

/**
 * How many pixels of the screen the keyboard is currently covering, or 0.
 *
 * Why this rather than KeyboardAvoidingView: everything that needed it here is
 * inside a `transparent` + `statusBarTranslucent` Modal, and Android does not
 * resize the window for one of those. KeyboardAvoidingView has nothing to react
 * to in that case and behaves differently from the same component on a plain
 * screen -- which is how every sheet with a text field in it ended up under the
 * keyboard in all four apps. Reading the height and moving the surface ourselves
 * works identically on both platforms, inside a Modal or out of it.
 *
 * iOS gets the `Will` events so a surface can rise with the keyboard rather
 * than after it; Android only fires `Did`.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0)

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const show = Keyboard.addListener(showEvent, e => setHeight(e.endCoordinates?.height ?? 0))
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0))
    return () => { show.remove(); hide.remove() }
  }, [])

  return height
}
