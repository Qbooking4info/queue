/**
 * A sign-in that is going to be refused must never publish its session.
 *
 * Reported from a phone: entering hospital credentials made the app "appear to
 * want to open" and then drop straight back to the login page with no message.
 *
 * The cause was ordering, not the refusal. mockSignInWithPassword stores the session
 * before the surface check has decided whether the account belongs on this app;
 * the auth listener published it immediately, every app rendered its signed-in
 * branch, and the login screen unmounted with it. doSignIn then rejected the
 * account and signed it back out, a fresh login screen mounted, and the
 * setError() carrying the reason landed on a screen that no longer existed.
 *
 * So the refusal was right and invisible. These tests pin the ordering that
 * makes it visible: nothing is published until the account is allowed.
 */
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}))
jest.mock('react-native-url-polyfill/auto', () => ({}))
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}))

const SESSION = { user: { id: 'auth-1', user_metadata: {} } }

let mockAuthListener: ((event: string, session: unknown) => void) | undefined
const mockSignInWithPassword = jest.fn()
const mockSignOut = jest.fn(() => {
  mockAuthListener?.('SIGNED_OUT', null)
  return Promise.resolve({ error: null })
})
// What get_my_staff_profile returns. Empty = this account is not hospital staff,
// which is the reported case: a patient account used on the hospital app.
let mockStaffRows: unknown[] = []

jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(() => Promise.resolve({ data: { session: null } })),
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
        mockAuthListener = cb
        return { data: { subscription: { unsubscribe: jest.fn() } } }
      },
      signInWithPassword: (...a: unknown[]) => mockSignInWithPassword(...a),
      signOut: () => mockSignOut(),
    },
    rpc: jest.fn((name: string) =>
      Promise.resolve({ data: name === 'get_my_staff_profile' ? mockStaffRows : [], error: null })),
    from: () => {
      const b: Record<string, unknown> = {}
      ;['select', 'eq', 'or', 'order', 'limit', 'in'].forEach(m => { b[m] = jest.fn(() => b) })
      b.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }))
      b.single = jest.fn(() => Promise.resolve({ data: null, error: null }))
      b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok)
      return b
    },
  },
  publicDb: { from: () => ({ select: jest.fn() }) },
}))

import { AuthProvider, useAuth } from '../../contexts/AuthContext'

/** Renders the provider and hands back a live view of the context. */
function mountAuth() {
  const seen: { session: unknown; sessionEverPublished: boolean } = { session: null, sessionEverPublished: false }
  let api: ReturnType<typeof useAuth> | undefined

  function Probe() {
    const auth = useAuth()
    api = auth
    seen.session = auth.session
    if (auth.session) seen.sessionEverPublished = true
    return null
  }

  let tree: ReturnType<typeof create>
  act(() => { tree = create(createElement(AuthProvider, null, createElement(Probe))) })
  return { seen, get api() { return api! }, unmount: () => act(() => tree.unmount()) }
}

beforeEach(() => {
  mockStaffRows = []
  mockSignInWithPassword.mockReset()
  mockSignOut.mockClear()
  mockAuthListener = undefined
})

it('a patient account signing in on the hospital app is refused, and no session is ever published', async () => {
  // signInWithPassword is held open so the test controls the exact moment
  // Supabase publishes the session -- while the surface check is still running.
  // Letting the mock drive its own timing lets React batch the publish and the
  // sign-out into a single commit, and then the transient session that caused
  // this bug is invisible to the test as well as to the assertion.
  let release: ((v: unknown) => void) | undefined
  mockSignInWithPassword.mockImplementation(() => new Promise(r => { release = r }))

  const h = mountAuth()
  let result: Promise<string | null> | undefined
  await act(async () => {
    result = h.api.signIn('someone@example.com', 'pw', 'hospital')
    await Promise.resolve()
  })

  // Supabase has stored the session and fires its event -- mid-check.
  await act(async () => { mockAuthListener?.('SIGNED_IN', SESSION) })

  // THE INVARIANT. Without the gate in the auth listener this is the SESSION,
  // the app renders its signed-in branch, and the login screen unmounts before
  // it can be told why the sign-in failed.
  expect(h.seen.session).toBeNull()
  expect(h.seen.sessionEverPublished).toBe(false)

  let message: string | null = null
  await act(async () => {
    release?.({ data: { user: SESSION.user, session: SESSION }, error: null })
    message = (await result) ?? null
  })

  // The caller gets a reason it can show, on a screen that was never unmounted.
  expect(message).toBe('This is a patient account. Please sign in from the Queue app.')
  expect(mockSignOut).toHaveBeenCalled()
  expect(h.seen.sessionEverPublished).toBe(false)
  h.unmount()
})

it('a genuine hospital staff account is let in, and its session IS published', async () => {
  mockStaffRows = [{ staff_role: 'admin', hospital_id: 'hosp-1', clinic_id: null }]
  mockSignInWithPassword.mockImplementation(async () => {
    mockAuthListener?.('SIGNED_IN', SESSION)
    await new Promise(r => setTimeout(r, 0))
    return { data: { user: SESSION.user, session: SESSION }, error: null }
  })

  const h = mountAuth()
  let message: string | null = 'unset'
  await act(async () => { message = await h.api.signIn('admin@hospital.test', 'pw', 'hospital') })

  expect(message).toBeNull()
  expect(mockSignOut).not.toHaveBeenCalled()
  // Held back during the check, then published once the account was allowed --
  // otherwise a valid sign-in would never open the app at all.
  expect(h.seen.session).toBe(SESSION)
  h.unmount()
})
