/**
 * The filter sheet behind every "find a doctor" and "find a hospital" screen.
 *
 * One component, because the two searches ask most of the same questions and a
 * patient who learns the sheet on one should not meet a different one on the
 * other. What differs is passed in: the toggles (a hospital can be "open now",
 * which means nothing for a doctor) and whether specialty applies.
 *
 * Three principles it is built on, each of which cost something to honour:
 *
 *   * Every option returns results. States and cities come from
 *     /api/public/areas, derived from the hospitals actually registered, not
 *     from a list of Nigeria's 36 states. A patient who picks Zamfara and gets
 *     an empty list learns nothing about whether Queue covers Zamfara or
 *     whether the app is broken, and each option carries its count so they can
 *     see what they are choosing.
 *   * Distance is only offered when it can be honoured. It needs the phone's
 *     location; without permission the row explains itself and offers to ask,
 *     rather than appearing as a filter that silently does nothing.
 *   * Nothing is applied while you are still choosing. The sheet collects, and
 *     the footer applies -- so a slow network is not re-queried four times on
 *     the way to one answer, and "Clear all" is one tap rather than four.
 */
import { useState, useEffect } from 'react'
import { View, ScrollView } from 'react-native'
import { Text } from '../ui/Typography'
import { Sheet, Row, Hair, Chip, CardLabel, Btn, Notice, Mono } from '../q'
import { useTheme } from '../../contexts/ThemeContext'
import {
  listAreaStates, listAreasInState, getSpecialties,
  type AreaOption, type SpecialtyRow,
} from '../../lib/api'

/** Kilometres. `null` is "anywhere". */
export const DISTANCE_STEPS = [2, 5, 10, 25] as const

export interface SearchFilters {
  specialtyId: string | null
  specialtyName: string | null
  state: string | null
  city: string | null
  lga: string | null
  /** Kilometres from the patient, or null for no distance limit. */
  withinKm: number | null
  /** Screen-specific toggles, keyed by the caller's own values. */
  toggles: string[]
}

export const EMPTY_FILTERS: SearchFilters = {
  specialtyId: null, specialtyName: null,
  state: null, city: null, lga: null,
  withinKm: null, toggles: [],
}

/** How many of the filters are actually narrowing anything. Drives the badge. */
export function activeFilterCount(f: SearchFilters): number {
  return (f.specialtyId ? 1 : 0)
    + (f.state ? 1 : 0)
    + (f.city ? 1 : 0)
    + (f.lga ? 1 : 0)
    + (f.withinKm != null ? 1 : 0)
    + f.toggles.length
}

/** A one-line summary for the chip row, so the screen says what is applied. */
export function describeFilters(f: SearchFilters, toggleLabels: Record<string, string>): string[] {
  const out: string[] = []
  if (f.specialtyName) out.push(f.specialtyName)
  if (f.withinKm != null) out.push(`Within ${f.withinKm} km`)
  if (f.lga) out.push(f.lga)
  if (f.city) out.push(f.city)
  if (f.state && !f.city && !f.lga) out.push(f.state)
  for (const key of f.toggles) out.push(toggleLabels[key] ?? key)
  return out
}

export interface SearchFilterSheetProps {
  value: SearchFilters
  onApply: (next: SearchFilters) => void
  onClose: () => void
  /** Hidden for a hospital search, where specialty is a property of the doctors inside. */
  showSpecialty?: boolean
  /** The screen's own toggles, e.g. "Open now" / "Accepts HMO". */
  toggles?: { key: string; label: string; hint?: string }[]
  /** Null when the patient has not granted location. */
  hasCoords: boolean
  onRequestLocation?: () => void
  title?: string
}

export function SearchFilterSheet({
  value, onApply, onClose,
  showSpecialty = true, toggles = [],
  hasCoords, onRequestLocation,
  title = 'Filters',
}: SearchFilterSheetProps) {
  const { theme: t } = useTheme()

  // Edited locally and handed back on Apply -- see the note at the top.
  const [draft, setDraft] = useState<SearchFilters>(value)

  const [specialties, setSpecialties] = useState<SpecialtyRow[]>([])
  const [states, setStates] = useState<AreaOption[]>([])
  const [cities, setCities] = useState<AreaOption[]>([])
  const [lgas, setLgas] = useState<AreaOption[]>([])
  const [areaOpen, setAreaOpen] = useState(false)
  const [specialtyOpen, setSpecialtyOpen] = useState(false)

  useEffect(() => {
    let off = false
    listAreaStates().then(r => { if (!off) setStates(r.states) })
    if (showSpecialty) getSpecialties().then(r => { if (!off) setSpecialties(r) })
    return () => { off = true }
  }, [showSpecialty])

  // The cities and LGAs of whichever state is chosen. Cleared with the state,
  // because a city from the previous state would filter to nothing.
  useEffect(() => {
    let off = false
    if (!draft.state) { setCities([]); setLgas([]); return }
    listAreasInState(draft.state).then(r => {
      if (off) return
      setCities(r.cities)
      setLgas(r.lgas)
    })
    return () => { off = true }
  }, [draft.state])

  const set = (patch: Partial<SearchFilters>) => setDraft(d => ({ ...d, ...patch }))

  function toggle(key: string) {
    set({
      toggles: draft.toggles.includes(key)
        ? draft.toggles.filter(k => k !== key)
        : [...draft.toggles, key],
    })
  }

  const count = activeFilterCount(draft)

  // ── The state list, as its own sheet ──────────────────────────────────────
  if (areaOpen) {
    return (
      <Sheet
        title={draft.state ? draft.state : 'Where'}
        sub={draft.state ? 'Narrow it down, or pick the whole state' : 'States with hospitals on Queue'}
        onClose={() => setAreaOpen(false)}
      >
        <ScrollView style={{ maxHeight: 420 }}>
          {!draft.state ? (
            states.length === 0 ? (
              <Notice tone="blue" icon="information-circle-outline">
                No states to choose from yet.
              </Notice>
            ) : (
              states.map((s, i) => (
                <View key={s.name}>
                  {i > 0 && <Hair />}
                  <Row
                    icon="map-outline"
                    title={s.name}
                    right={<Mono size={11.5} color={t.q.ink60}>{s.count}</Mono>}
                    chevron
                    onPress={() => set({ state: s.name, city: null, lga: null })}
                  />
                </View>
              ))
            )
          ) : (
            <View>
              <Row
                icon="checkmark-circle-outline"
                iconTone={!draft.city && !draft.lga ? 'teal' : 'neutral'}
                title={`Anywhere in ${draft.state}`}
                onPress={() => { set({ city: null, lga: null }); setAreaOpen(false) }}
              />
              <Hair />

              {/* LGA first when there is any, because that is the level a
                  Nigerian actually gives -- "Surulere", not "Lagos". It is
                  empty until hospitals.lga exists and is filled in, which is
                  why the row is conditional rather than always drawn with
                  nothing in it. See migration 20261202000001. */}
              {lgas.length > 0 && (
                <>
                  <View style={{ padding: 14, paddingBottom: 6 }}>
                    <CardLabel>Local government area</CardLabel>
                  </View>
                  {lgas.map(l => (
                    <View key={`lga:${l.name}`}>
                      <Row
                        icon="location-outline"
                        iconTone={draft.lga === l.name ? 'teal' : 'neutral'}
                        title={l.name}
                        right={<Mono size={11.5} color={t.q.ink60}>{l.count}</Mono>}
                        onPress={() => { set({ lga: l.name, city: null }); setAreaOpen(false) }}
                      />
                      <Hair />
                    </View>
                  ))}
                </>
              )}

              <View style={{ padding: 14, paddingBottom: 6 }}>
                <CardLabel>City or town</CardLabel>
              </View>
              {cities.length === 0 ? (
                <View style={{ padding: 14 }}>
                  <Text style={{ fontSize: 13, color: t.q.ink60 }}>
                    Nothing more specific recorded for {draft.state}.
                  </Text>
                </View>
              ) : cities.map(c => (
                <View key={`city:${c.name}`}>
                  <Row
                    icon="business-outline"
                    iconTone={draft.city === c.name ? 'teal' : 'neutral'}
                    title={c.name}
                    right={<Mono size={11.5} color={t.q.ink60}>{c.count}</Mono>}
                    onPress={() => { set({ city: c.name, lga: null }); setAreaOpen(false) }}
                  />
                  <Hair />
                </View>
              ))}

              <Row
                icon="arrow-back-outline"
                title="Choose a different state"
                onPress={() => set({ state: null, city: null, lga: null })}
              />
            </View>
          )}
        </ScrollView>
      </Sheet>
    )
  }

  // ── The specialty list, as its own sheet ──────────────────────────────────
  if (specialtyOpen) {
    return (
      <Sheet title="Specialty" sub="What the doctor is trained in" onClose={() => setSpecialtyOpen(false)}>
        <ScrollView style={{ maxHeight: 420 }}>
          <Row
            icon="checkmark-circle-outline"
            iconTone={!draft.specialtyId ? 'teal' : 'neutral'}
            title="Any specialty"
            onPress={() => { set({ specialtyId: null, specialtyName: null }); setSpecialtyOpen(false) }}
          />
          {specialties.map(sp => (
            <View key={sp.id}>
              <Hair />
              <Row
                icon="medkit-outline"
                iconTone={draft.specialtyId === sp.id ? 'teal' : 'neutral'}
                title={sp.name}
                onPress={() => {
                  set({ specialtyId: sp.id, specialtyName: sp.name })
                  setSpecialtyOpen(false)
                }}
              />
            </View>
          ))}
        </ScrollView>
      </Sheet>
    )
  }

  // ── The sheet itself ──────────────────────────────────────────────────────
  return (
    <Sheet
      title={title}
      sub={count > 0 ? `${count} applied` : 'Narrow the list'}
      onClose={onClose}
    >
      <View style={{ gap: 4 }}>
        {showSpecialty && (
          <>
            <Row
              icon="medkit-outline"
              title="Specialty"
              right={
                <Text style={{ fontSize: 14, fontWeight: draft.specialtyName ? '700' : '400', color: draft.specialtyName ? t.q.ink : t.q.ink60 }}>
                  {draft.specialtyName ?? 'Any'}
                </Text>
              }
              chevron
              onPress={() => setSpecialtyOpen(true)}
            />
            <Hair />
          </>
        )}

        <Row
          icon="map-outline"
          title="Where"
          right={
            <Text style={{ fontSize: 14, fontWeight: (draft.lga || draft.city || draft.state) ? '700' : '400', color: (draft.lga || draft.city || draft.state) ? t.q.ink : t.q.ink60 }}>
              {draft.lga ?? draft.city ?? draft.state ?? 'Anywhere'}
            </Text>
          }
          chevron
          onPress={() => setAreaOpen(true)}
        />
        <Hair />

        {/* Proximity. Only a real filter with a real position, so without one
            it says so and offers to ask rather than sitting there inert. */}
        <View style={{ padding: 14, gap: 10 }}>
          <CardLabel>Distance from you</CardLabel>
          {hasCoords ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Anywhere" on={draft.withinKm == null} onPress={() => set({ withinKm: null })} />
              {DISTANCE_STEPS.map(km => (
                <Chip
                  key={km}
                  label={`Within ${km} km`}
                  on={draft.withinKm === km}
                  onPress={() => set({ withinKm: km })}
                />
              ))}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Notice tone="blue" icon="navigate-outline">
                Turn on location to sort by how close somewhere is, and to filter by distance.
              </Notice>
              {!!onRequestLocation && (
                <Btn label="Use my location" variant="secondary" icon="navigate-outline"
                  onPress={onRequestLocation} />
              )}
            </View>
          )}
        </View>

        {toggles.length > 0 && (
          <>
            <Hair />
            <View style={{ padding: 14, gap: 10 }}>
              <CardLabel>Only show</CardLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {toggles.map(tg => (
                  <Chip
                    key={tg.key}
                    label={tg.label}
                    on={draft.toggles.includes(tg.key)}
                    onPress={() => toggle(tg.key)}
                  />
                ))}
              </View>
            </View>
          </>
        )}

        <View style={{ flexDirection: 'row', gap: 10, padding: 14, paddingTop: 4 }}>
          <Btn
            label="Clear all"
            variant="ghost"
            disabled={count === 0}
            onPress={() => setDraft(EMPTY_FILTERS)}
          />
          <Btn grow label={count > 0 ? `Show results · ${count}` : 'Show results'}
            onPress={() => { onApply(draft); onClose() }} />
        </View>
      </View>
    </Sheet>
  )
}
