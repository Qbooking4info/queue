import { useMemo, useState } from 'react'
import { View, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { filterList, groupBy } from '../../lib/clinicalCatalog'
import { Sheet, SearchField, Hair, Mono, Empty } from '../q'

/**
 * The dropdown behind the consultation plan's fields: a searchable list of
 * common diagnoses, drugs or tests that fills the form in rather than replacing
 * it.
 *
 * It is a bottom sheet and not a native picker for two reasons. A native picker
 * on Android shows one line at a time, which is useless for a list of forty
 * where the doctor is scanning for a name they half-remember; and a picker
 * returns a value, where this has to return a whole row -- picking a drug fills
 * the dose, the frequency and the duration at once, which is the entire point
 * of asking.
 *
 * Nothing it fills is locked. A pick writes into ordinary text fields the
 * prescriber then edits, and `caution` says so at the top of every sheet that
 * fills a clinical number, because a default dose that looks authoritative is
 * the one real hazard in a feature like this.
 */
export function PickSheet<T extends { label: string; code?: string; search?: string }>({
  title, sub, caution, placeholder, items, groups, groupOf, lineOf, codeOf, onPick, onClose,
}: {
  title: string
  sub?: string | null
  /** Shown once, above the list, in amber. For sheets that prefill a dose. */
  caution?: string
  placeholder: string
  items: T[]
  /** Group headings, in order. Omit for a flat list. */
  groups?: readonly string[]
  groupOf?: (item: T) => string
  /** The second line on a row -- the regimen, the route, the caution. */
  lineOf?: (item: T) => string | null
  /** A short code shown right-aligned in mono, e.g. the ICD-10. */
  codeOf?: (item: T) => string | null
  onPick: (item: T) => void
  onClose: () => void
}) {
  const { theme: t } = useTheme()
  const [query, setQuery] = useState('')

  const sections = useMemo(() => {
    const hits = filterList(items, query)
    if (!groups || !groupOf) return [{ group: null as string | null, items: hits }]
    return groupBy(hits, groups as string[], groupOf)
      .map(g => ({ group: g.group as string | null, items: g.items }))
  }, [items, query, groups, groupOf])

  const total = sections.reduce((n, s) => n + s.items.length, 0)

  return (
    <Sheet title={title} sub={sub} onClose={onClose}>
      {!!caution && (
        <View style={{
          marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12,
          backgroundColor: t.q.amberBg, borderWidth: 1, borderColor: `${t.q.amber}55`,
          flexDirection: 'row', gap: 9, alignItems: 'flex-start',
        }}>
          <Ionicons name="alert-circle-outline" size={16} color={t.q.amber} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: t.q.ink70 }}>{caution}</Text>
        </View>
      )}

      <SearchField value={query} onChangeText={setQuery} placeholder={placeholder} />

      {total === 0 ? (
        <Empty icon="search-outline" title="Nothing matches"
          body={`Close this and type "${query.trim()}" in yourself — the list is a shortcut, not a limit.`} />
      ) : sections.map((section, si) => (
        <View key={section.group ?? `s${si}`}>
          {!!section.group && (
            <View style={{ paddingHorizontal: 18, paddingTop: si === 0 ? 10 : 16, paddingBottom: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', color: t.q.ink60 }}>
                {section.group}
              </Text>
            </View>
          )}
          {section.items.map((item, i) => {
            const line = lineOf?.(item) ?? null
            const code = codeOf?.(item) ?? null
            return (
              <View key={`${item.label}-${i}`}>
                {i > 0 && <Hair />}
                <Pressable
                  onPress={() => { haptics.tap(); onPick(item); onClose() }}
                  accessibilityRole="button"
                  accessibilityLabel={[item.label, line].filter(Boolean).join('. ')}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    paddingHorizontal: 16, paddingVertical: 11,
                    backgroundColor: pressed ? t.q.field : 'transparent',
                  })}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ fontSize: 14.5, fontWeight: '600', color: t.q.ink }}>{item.label}</Text>
                    {!!line && (
                      <Text style={{ fontSize: 12, lineHeight: 17, color: t.q.ink60 }}>{line}</Text>
                    )}
                  </View>
                  {!!code && <Mono size={11.5} weight="700" color={t.q.ink60}>{code}</Mono>}
                  <Ionicons name="add" size={18} color={t.q.primary} />
                </Pressable>
              </View>
            )
          })}
        </View>
      ))}
    </Sheet>
  )
}

/**
 * The control that opens one: a full-width dashed row under a field, reading
 * "Choose from common medications".
 *
 * Dashed rather than a solid secondary button so it does not compete with the
 * form's own save action -- it is an aid to filling the field above it, not a
 * step in the flow.
 */
export function PickTrigger({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={() => { haptics.tap(); onPress() }}
      accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        minHeight: 42, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed',
        borderColor: pressed ? t.q.primary : t.q.line,
        backgroundColor: pressed ? `${t.q.primary}12` : 'transparent',
      })}>
      <Ionicons name="list-outline" size={16} color={t.q.primary} />
      <Text style={{ fontSize: 13, fontWeight: '600', color: t.q.primary }}>{label}</Text>
    </Pressable>
  )
}
