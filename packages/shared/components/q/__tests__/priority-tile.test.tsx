/**
 * The priority tile inverts, and nothing in the kit does.
 *
 * Every other surface draws near-black ink on white and reads its colours from
 * `theme.q`. This tile draws on a saturated dark teal, so a single colour that
 * slipped back to `q.ink` would be near-black on dark teal -- invisible, and
 * invisible in exactly the place the patient looks first. That failure does not
 * show up in a typecheck (both are strings), does not show up on web (the tile
 * still renders, just unreadably), and the one person who would catch it is
 * holding a phone.
 *
 * So these tests assert the resolved colour of every piece of text on the tile
 * against the inverted palette, and assert it is NOT the theme's own ink. The
 * carousel tests cover the other invisible failure: dots that disagree with
 * which page is on screen.
 */
import { createElement } from 'react'
import { act, create, type ReactTestInstance } from 'react-test-renderer'
import { PriorityTile, PriorityCarousel, PriorityAvatar } from '../PriorityTile'
import { priorityTile } from '../../../theme/queueTokens'

const THEME_INK = '#0B1114'  // q.ink on the light palette: what must NOT appear

jest.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    isDark: false,
    q: { ink: '#0B1114', ink60: '#55656B', primary: '#0F766E', line: 'rgba(11,17,20,0.09)' },
    theme: {
      isDark: false,
      q: { ink: '#0B1114', ink60: '#55656B', primary: '#0F766E', line: 'rgba(11,17,20,0.09)' },
    },
  }),
}))

const P = priorityTile.light

function render(el: React.ReactElement) {
  let tree: ReturnType<typeof create>
  act(() => { tree = create(el) })
  return tree!
}

/** Every rendered Text node, with its style flattened. */
function texts(tree: ReturnType<typeof create>): ReactTestInstance[] {
  return tree.root.findAll(n => typeof n.type === 'string' && n.type === 'Text', { deep: true })
}

function flat(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat))
  return (style ?? {}) as Record<string, unknown>
}

function colourOf(tree: ReturnType<typeof create>, content: string): unknown {
  const node = texts(tree).find(n => ([] as unknown[]).concat(n.props.children).includes(content))
  if (!node) throw new Error(`no Text node rendered "${content}"`)
  return flat(node.props.style).color
}

/** Every background colour in the tree, for finding the ground. */
function grounds(tree: ReturnType<typeof create>): unknown[] {
  return tree.root.findAll(n => typeof n.type === 'string', { deep: true })
    .map(n => flat(n.props.style).backgroundColor)
    .filter(Boolean)
}

/**
 * Hands the carousel the width it would get from a real layout pass. onLayout
 * never fires in the test renderer, and the carousel deliberately renders only
 * page one until it has measured -- so without this every carousel test would
 * be exercising the unmeasured fallback and nothing else.
 *
 * A no-op when there is nothing measurable, which is itself correct: a
 * single-page carousel renders its one page with no measuring container.
 */
function layout(tree: ReturnType<typeof create>, width = 360) {
  const node = tree.root.findAll(n => typeof n.props?.onLayout === 'function', { deep: true })[0]
  if (!node) return
  act(() => { node.props.onLayout({ nativeEvent: { layout: { width, height: 200 } } }) })
}

const base = { label: 'In the queue', title: 'Dr Adaeze Okonkwo', sub: 'Cardiology · Lagoon Hospital' }

describe('PriorityTile — the inversion', () => {
  it('draws its ground in the tile teal, not on a theme surface', () => {
    expect(grounds(render(createElement(PriorityTile, base)))).toContain(P.bg)
  })

  it('draws the title in the tile ink, never the theme ink', () => {
    const tree = render(createElement(PriorityTile, base))
    expect(colourOf(tree, base.title)).toBe(P.ink)
    expect(colourOf(tree, base.title)).not.toBe(THEME_INK)
  })

  it('draws the eyebrow in the mint, which is what makes it legible at 11.5px', () => {
    expect(colourOf(render(createElement(PriorityTile, base)), base.label)).toBe(P.accent)
  })

  it('draws the sub line in the tile’s own 70% ink', () => {
    expect(colourOf(render(createElement(PriorityTile, base)), base.sub)).toBe(P.ink70)
  })

  it('draws a figure, its label and its note in tile inks', () => {
    const tree = render(createElement(PriorityTile, {
      ...base,
      figures: [{ label: 'Now serving', value: '12', note: 'between patients', accent: true }],
    }))
    expect(colourOf(tree, '12')).toBe(P.accent)
    expect(colourOf(tree, 'Now serving')).toBe(P.ink60)
    expect(colourOf(tree, 'between patients')).toBe(P.ink60)
  })

  it('draws the hero figure in full-strength tile ink, since it is read across a room', () => {
    const tree = render(createElement(PriorityTile, {
      ...base, figures: [{ label: 'Your number', value: 7, hero: true }],
    }))
    expect(colourOf(tree, 7 as never)).toBe(P.ink)
  })

  it('draws an action label in tile ink, not the theme’s teal', () => {
    const tree = render(createElement(PriorityTile, {
      ...base, actions: [{ label: 'Live queue', onPress: () => {} }],
    }))
    expect(colourOf(tree, 'Live queue')).toBe(P.ink)
    expect(colourOf(tree, 'Live queue')).not.toBe('#0F766E')
  })

  it('draws the note in tile ink', () => {
    const tree = render(createElement(PriorityTile, { ...base, note: '3 people ahead of you.' }))
    expect(colourOf(tree, '3 people ahead of you.')).toBe(P.ink70)
  })

  it('puts an avatar’s initials in tile ink, which kit’s Initials cannot do', () => {
    // The reason PriorityAvatar exists at all: kit's Initials hard-codes q.ink.
    const tree = render(createElement(PriorityAvatar, { name: 'Dr Adaeze Okonkwo' }))
    expect(colourOf(tree, 'AO')).toBe(P.ink)
  })
})

describe('PriorityTile — status pill', () => {
  it('uses the translucent ground for a pill that is only informing', () => {
    const tree = render(createElement(PriorityTile, { ...base, pill: { label: 'Checked in' } }))
    expect(colourOf(tree, 'Checked in')).toBe(P.pillInk)
    expect(grounds(tree)).toContain(P.pillBg)
  })

  it('uses the amber for the states that need the patient to act', () => {
    // "Pay to hold" has to out-shout a tile that is already saturated, or an
    // unpaid booking reads exactly like a confirmed one.
    const tree = render(createElement(PriorityTile, {
      ...base, pill: { label: 'Pay to hold', urgent: true },
    }))
    expect(colourOf(tree, 'Pay to hold')).toBe(P.urgentInk)
    expect(grounds(tree)).toContain(P.urgentBg)
  })
})

describe('PriorityTile — what it leaves out', () => {
  it('renders no figure strip, note or actions when it was given none', () => {
    const tree = render(createElement(PriorityTile, base))
    // A hairline is drawn only above a section that exists, so counting them
    // catches an empty strip that an eyeball would miss.
    const hairlines = tree.root.findAll(n => typeof n.type === 'string', { deep: true })
      .filter(n => flat(n.props.style).backgroundColor === P.line && flat(n.props.style).height === 1)
    expect(hairlines).toHaveLength(0)
  })

  it('drops falsy meta entries rather than printing gaps', () => {
    // visit.start_time and visit.booking_ref are both nullable, and a tile with
    // "Today · ·" in it looks broken.
    const tree = render(createElement(PriorityTile, {
      ...base, meta: ['Today', null, undefined, false, 'QUE-00421'],
    }))
    expect(() => colourOf(tree, 'Today')).not.toThrow()
    expect(() => colourOf(tree, 'QUE-00421')).not.toThrow()
  })
})

describe('PriorityCarousel', () => {
  const page = (k: string) => createElement(PriorityTile, { key: k, label: k, title: k })

  /** The dots, by the only thing that identifies them: their own label. */
  function dots(tree: ReturnType<typeof create>) {
    const seen = new Map<string, ReactTestInstance>()
    for (const n of tree.root.findAll(
      n => typeof n.props?.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Show '),
      { deep: true },
    )) if (!seen.has(n.props.accessibilityLabel)) seen.set(n.props.accessibilityLabel, n)
    return [...seen.values()]
  }

  it('shows no dots and no scroller for a single page', () => {
    const tree = render(createElement(PriorityCarousel, null, page('a')))
    layout(tree)
    expect(tree.root.findAll(n => typeof n.type === 'string' && n.type === 'RCTScrollView').length).toBe(0)
    expect(dots(tree)).toHaveLength(0)
  })

  it('renders only page one until it has been measured', () => {
    // The deliberate fallback: a half-laid-out row of pages is worse than the
    // one page the patient was going to be looking at anyway.
    const tree = render(createElement(PriorityCarousel, null, page('appointment'), page('care plan')))
    const shown = texts(tree).flatMap(n => ([] as unknown[]).concat(n.props.children))
    expect(shown).toContain('appointment')
    expect(shown).not.toContain('care plan')
  })

  it('renders one page per child once measured, with the appointment first', () => {
    const tree = render(createElement(PriorityCarousel, null, page('appointment'), page('care plan')))
    layout(tree)
    const labels = texts(tree)
      .flatMap(n => ([] as unknown[]).concat(n.props.children))
      .filter(c => c === 'appointment' || c === 'care plan')
    expect(labels[0]).toBe('appointment')
    expect(labels).toContain('care plan')
  })

  it('gives every page a dot, and marks exactly one selected', () => {
    const tree = render(createElement(PriorityCarousel, null, page('a'), page('b'), page('c')))
    layout(tree)
    const d = dots(tree)
    expect(d).toHaveLength(3)
    expect(d.filter(x => x.props.accessibilityState.selected)).toHaveLength(1)
    expect(d[0].props.accessibilityState.selected).toBe(true)
  })

  it('moves the selected dot when the carousel is scrolled to another page', () => {
    // The dots are the only thing telling the patient there IS a second page,
    // so a dot that stays on page one while page two is on screen is worse
    // than no dots at all.
    const tree = render(createElement(PriorityCarousel, null, page('a'), page('b')))
    layout(tree, 360)
    const scroller = tree.root.findAll(n => typeof n.props?.onMomentumScrollEnd === 'function', { deep: true })[0]
    act(() => { scroller.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 360 } } }) })
    expect(dots(tree)[1].props.accessibilityState.selected).toBe(true)
  })

  it('also follows a slow drag, which fires no momentum event', () => {
    const tree = render(createElement(PriorityCarousel, null, page('a'), page('b')))
    layout(tree, 360)
    const scroller = tree.root.findAll(n => typeof n.props?.onScrollEndDrag === 'function', { deep: true })[0]
    act(() => { scroller.props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 360 } } }) })
    expect(dots(tree)[1].props.accessibilityState.selected).toBe(true)
  })

  it('ignores a conditionally absent page instead of rendering a blank one', () => {
    // The home screen passes `{visit && <PriorityTile/>}`, so false reaches
    // here whenever the patient has no booking.
    const tree = render(createElement(PriorityCarousel, null, false, page('care plan'), null))
    layout(tree)
    expect(tree.root.findAll(n => typeof n.type === 'string' && n.type === 'RCTScrollView').length).toBe(0)
    const shown = texts(tree).flatMap(n => ([] as unknown[]).concat(n.props.children))
    expect(shown).toContain('care plan')
  })
})
