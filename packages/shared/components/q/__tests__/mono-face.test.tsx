import { mono, monoFamily, MONO } from '../kit'
import { QUEUE_FONTS } from '../../ui/Typography'

// kit pulls in ThemeContext, which pulls in AsyncStorage's native module.
// Nothing here renders, so the real provider is not needed.
jest.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: { q: { ink: '#000', ink60: '#666' } } }),
}))

/**
 * JetBrains Mono is the figure face: every number a person compares down a
 * column is set in it. A custom font file carries one weight, so the weight has
 * to choose the family -- these guard the two ways that goes wrong.
 */
describe('the mono face', () => {
  it('asks for a face that is actually loaded', () => {
    const loaded = Object.keys(QUEUE_FONTS)
    for (const w of ['400', '500', '600', '700', '800', 'bold', 'normal'] as const) {
      // The web stack is appended after the family name; the family is first.
      const family = monoFamily(w).split(',')[0]
      expect(loaded).toContain(family)
    }
  })

  it('picks a heavier face for a heavier weight', () => {
    expect(monoFamily('400')).toContain('400Regular')
    expect(monoFamily('600')).toContain('600SemiBold')
    expect(monoFamily('700')).toContain('700Bold')
    expect(monoFamily('bold')).toContain('700Bold')
  })

  it('never also sets a fontWeight, which would synthesise bold on top of it', () => {
    for (const w of ['400', '600', '700'] as const) {
      expect(mono(w).fontWeight).toBe('normal')
    }
  })

  it('still exports the regular face under the old name', () => {
    expect(MONO).toBe(monoFamily('400'))
  })

  it('loads only the three weights the kit draws', () => {
    const monoFaces = Object.keys(QUEUE_FONTS).filter(k => k.startsWith('JetBrainsMono_'))
    expect(monoFaces.sort()).toEqual([
      'JetBrainsMono_400Regular', 'JetBrainsMono_600SemiBold', 'JetBrainsMono_700Bold',
    ])
  })
})
