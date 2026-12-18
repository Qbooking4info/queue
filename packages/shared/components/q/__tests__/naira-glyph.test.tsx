/**
 * The naira sign must not be drawn in the monospace face.
 *
 * Reported from a phone: every price in the patient app showed a box instead of
 * ₦. The cause is glyph coverage. Prices are <Mono>, which sets fontFamily to
 * the platform monospace face -- Roboto Mono on Android, Menlo on iOS -- and
 * neither carries U+20A6. React Native does not fall back per-glyph inside a
 * styled run, so the device draws tofu.
 *
 * Plus Jakarta Sans, the app's body face, does carry it. That was established by
 * reading the cmap of every bundled .ttf rather than assumed, because the first
 * theory -- that the bundled font was missing the glyph -- turned out to be
 * wrong, and "add a font" would have been a 300KB fix for the wrong problem.
 *
 * So <Mono> splits the string and hands the symbol to the body face. This test
 * pins that split, because the failure is invisible everywhere it can be
 * cheaply checked: it does not reproduce on web (the CSS stack falls back) and
 * it does not reproduce in a snapshot (the character is present either way --
 * only the FONT is wrong).
 */
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import { Mono, monoFamily, NAIRA } from '../kit'

/** The face `Mono` resolves to at its default weight (600). */
const MONO_DEFAULT = monoFamily('600')

jest.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: { q: { ink: '#000', ink60: '#666' } } }),
}))

/** Every Text node in the tree, with the fontFamily that actually applies. */
function textRuns(node: ReturnType<typeof create>) {
  return node.root.findAll(
    n => typeof n.type === 'string' && n.type === 'Text',
    { deep: true },
  )
}

function render(children: React.ReactNode) {
  // act(), or the renderer is torn down before .root can be read.
  let tree: ReturnType<typeof create>
  act(() => { tree = create(createElement(Mono, null, children)) })
  return tree!
}

/** Flattens an RN style prop, which may be a nested array. */
function flat(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat))
  return (style ?? {}) as Record<string, unknown>
}

/** The Text run that actually contains the ₦ character. */
function symbolRun(tree: ReturnType<typeof create>) {
  return textRuns(tree).find(r => ([] as unknown[]).concat(r.props.children).includes(NAIRA))
}

/**
 * The font the symbol ends up in. Not `undefined`, as first assumed: leaving
 * fontFamily off is how the symbol is OPTED IN to the body face, and
 * Typography's Text then fills in the concrete per-weight family. Asserting the
 * resolved name is the stronger check anyway -- it proves the glyph is being
 * taken from the face that was verified to have it, not merely that it is not
 * monospace.
 */
const BODY_FACE = /^PlusJakartaSans_/

describe('Mono — naira sign', () => {
  it('draws the symbol in the body face, not the mono face', () => {
    // The shape every price uses: <Mono>₦{n.toLocaleString()}</Mono>, which
    // arrives as the children array ['₦', '15,000'].
    const run = symbolRun(render([NAIRA, '15,000']))
    expect(run).toBeTruthy()
    const family = flat(run!.props.style).fontFamily
    expect(family).toMatch(BODY_FACE)
    expect(family).not.toBe(MONO_DEFAULT)
  })

  it('still draws the digits in the mono face, so columns line up', () => {
    // The point of Mono. If this regresses, a changing digit shifts its
    // neighbours and the queue/price columns stop aligning.
    const tree = render([NAIRA, '15,000'])
    const outer = textRuns(tree)[0]
    expect(flat(outer.props.style).fontFamily).toBe(MONO_DEFAULT)
  })

  it('renders the whole amount, symbol and digits, with nothing dropped', () => {
    const text = render([NAIRA, '15,000']).root
      .findAll(n => typeof n.type === 'string', { deep: true })
      .flatMap(n => ([] as unknown[]).concat(n.props.children))
      .filter(c => typeof c === 'string')
      .join('')
    expect(text).toContain(NAIRA)
    expect(text).toContain('15,000')
  })

  it('splits a single string that embeds the symbol', () => {
    // DetailRow's mono path passes one pre-formatted string, e.g. "₦20,500" --
    // a different code path from the two-child case above, and the one every
    // "Total paid" row in the booking flow goes through.
    const run = symbolRun(render(`${NAIRA}20,500`))
    expect(run).toBeTruthy()
    expect(flat(run!.props.style).fontFamily).toMatch(BODY_FACE)
  })

  it('leaves text with no naira sign completely alone', () => {
    // Mono's other callers -- booking refs, clock times, queue counters -- must
    // not be split or restyled.
    const runs = textRuns(render('QUE-00421'))
    expect(runs).toHaveLength(1)
    expect(flat(runs[0].props.style).fontFamily).toBe(MONO_DEFAULT)
    // Children.map always hands back an array, even for a single child.
    expect(([] as unknown[]).concat(runs[0].props.children)).toEqual(['QUE-00421'])
  })
})
