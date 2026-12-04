// Doctor-first discovery -- separate from SearchScreen, which searches
// hospitals. Shows every registered, active doctor, not just ones accepting
// direct (no-hospital) bookings: a doctor who has not opted into that still
// appears with their hospital affiliation, just without a direct-booking CTA
// on their profile.
//
// Filtering is in a sheet (SearchFilterSheet, shared with the hospital search)
// rather than a chip row. The chip row held two options and could not grow:
// specialty, state, LGA, city and distance do not fit on one scrolling line,
// and a patient with four filters applied could not see what they were. The
// row that remains shows what IS applied, which is the thing worth the space.
import { useState, useEffect, useCallback, useMemo } from 'react'
import { View, ActivityIndicator, ScrollView, Pressable } from 'react-native'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@queue/shared/components/ui/Typography'
import { searchIndependentDoctors, type IndependentDoctor } from '@queue/shared/lib/api'
import { DoctorListItem } from '@queue/shared/components/doctor/DoctorListItem'
import {
  SearchFilterSheet, EMPTY_FILTERS, activeFilterCount, describeFilters,
  type SearchFilters,
} from '@queue/shared/components/search/SearchFilterSheet'
import { useLocation, distanceKm } from '@queue/shared/contexts/LocationContext'
import { haptics } from '@queue/shared/lib/haptics'
import { Screen, AppBar, Body, Card, Hair, Chip, SearchField, Empty, Mono } from '@queue/shared/components/q'

interface Props { navigation: any; route?: any }

/** Doctor-side toggles. A doctor cannot be "open now" or "accept HMO". */
const TOGGLES = [
  { key: 'virtual', label: 'Sees patients online' },
  { key: 'home_visit', label: 'Does home visits' },
]
const TOGGLE_LABELS = Object.fromEntries(TOGGLES.map(tg => [tg.key, tg.label]))

export function DoctorSearchScreen({ navigation, route }: Props) {
  const { theme: t } = useTheme()
  const { coords, request } = useLocation()

  const specialtyName: string | undefined = route?.params?.specialtyName

  const [q, setQ] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [doctors, setDoctors] = useState<IndependentDoctor[]>([])
  const [loading, setLoading] = useState(true)

  // Arriving from a specialty tile, or from Virtual care having chosen a mode,
  // pre-applies that as a filter rather than as a hidden constraint the patient
  // cannot see or undo -- which is what the old route params did.
  const [filters, setFilters] = useState<SearchFilters>({
    ...EMPTY_FILTERS,
    specialtyId: route?.params?.specialtyId ?? null,
    specialtyName: specialtyName ?? null,
    toggles: route?.params?.initialFilter && route.params.initialFilter !== 'all'
      ? [route.params.initialFilter]
      : [],
  })

  const load = useCallback(async () => {
    setLoading(true)
    setDoctors(await searchIndependentDoctors({
      q: q.trim() || undefined,
      specialtyId: filters.specialtyId ?? undefined,
      // One visit type goes to the server; both selected means no constraint,
      // since the server takes a single value and "online OR home visits" is
      // the whole list anyway.
      visitType: filters.toggles.length === 1
        ? (filters.toggles[0] as 'virtual' | 'home_visit')
        : undefined,
      state: filters.state ?? undefined,
      city: filters.city ?? undefined,
    }))
    setLoading(false)
  }, [q, filters])

  useEffect(() => {
    const id = setTimeout(load, 300) // debounce typing
    return () => clearTimeout(id)
  }, [load])

  /**
   * Distance, LGA and the both-toggles case are settled here rather than on the
   * server.
   *
   * A doctor has no position of their own -- theirs is wherever they practise,
   * which may be several hospitals -- so "how far away is this doctor" is the
   * nearest of them, and that is a calculation the phone can do with the coords
   * already in the payload. Sorting by it only when a distance filter is on:
   * otherwise the list keeps its alphabetical order, which is what someone
   * scanning for a name expects.
   */
  const shown = useMemo(() => {
    const withDistance = doctors.map(d => {
      if (!coords) return { d, km: null as number | null }
      const options = d.hospitals
        .filter(h => h.latitude != null && h.longitude != null)
        .map(h => distanceKm(coords, { latitude: h.latitude as number, longitude: h.longitude as number }))
      return { d, km: options.length ? Math.min(...options) : null }
    })

    let list = withDistance

    // Both toggles on: the server was given neither, so apply the union here.
    if (filters.toggles.length === 2) {
      list = list.filter(({ d }) => d.acceptsDirectVirtual || d.acceptsDirectHomeVisit)
    }

    if (filters.lga) {
      const needle = filters.lga.trim().toLowerCase()
      list = list.filter(({ d }) => d.hospitals.some(h =>
        // `lga` is not on the hospital payload yet (see migration
        // 20261202000001); city is checked too so an LGA name that is also a
        // city name still narrows rather than wiping the list.
        (h as { lga?: string | null }).lga?.trim().toLowerCase() === needle
        || h.city?.trim().toLowerCase() === needle))
    }

    if (filters.withinKm != null) {
      // A doctor whose hospitals have no coordinates is excluded from a
      // distance filter rather than assumed near: "within 5 km" that quietly
      // includes unknowns is not a distance filter.
      list = list.filter(({ km }) => km != null && km <= (filters.withinKm as number))
      list = [...list].sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
    }

    return list
  }, [doctors, coords, filters])

  const count = activeFilterCount(filters)
  const applied = describeFilters(filters, TOGGLE_LABELS)

  return (
    <Screen>
      <AppBar
        title={filters.specialtyName ? `${filters.specialtyName} doctors` : 'Find a doctor'}
        onBack={() => navigation.goBack()}
      />
      <SearchField value={q} onChangeText={setQ} placeholder="Doctor name or specialty…" />

      {/* What is applied, plus the way in. The filter button carries the count
          so a patient who has narrowed four ways can see that from here. */}
      <ScrollView
        horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' }}
        style={{ flexGrow: 0 }}
      >
        <Pressable
          onPress={() => { haptics.tap(); setSheetOpen(true) }}
          accessibilityRole="button"
          accessibilityLabel={count > 0 ? `Filters, ${count} applied` : 'Filters'}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 6,
            minHeight: 36, paddingHorizontal: 14, borderRadius: 999,
            borderWidth: 1,
            borderColor: count > 0 ? t.q.primary : t.q.line,
            backgroundColor: count > 0 ? t.q.sel : 'transparent',
          }}
        >
          <Ionicons name="options-outline" size={15} color={count > 0 ? t.q.primary : t.q.ink70} />
          <Text style={{ fontSize: 13.5, fontWeight: '600', color: count > 0 ? t.q.primary : t.q.ink70 }}>
            Filters
          </Text>
          {count > 0 && <Mono size={11.5} weight="700" color={t.q.primary}>{count}</Mono>}
        </Pressable>

        {applied.map(label => (
          <Chip key={label} label={label} on onPress={() => { haptics.tap(); setSheetOpen(true) }} />
        ))}
        {count > 0 && (
          <Chip label="Clear" icon="close-outline" onPress={() => { haptics.tap(); setFilters(EMPTY_FILTERS) }} />
        )}
      </ScrollView>

      {loading ? (
        <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
      ) : (
        <Body>
          {shown.length === 0 ? (
            <Card>
              <Empty
                icon="medkit-outline"
                title="No doctors match that"
                body={count > 0
                  ? 'Nothing fits every filter. Widening the distance or the area usually helps most.'
                  : 'Try a shorter search, or browse by specialty instead.'}
                action={count > 0 ? 'Clear the filters' : 'Browse by specialty'}
                onAction={() => count > 0
                  ? setFilters(EMPTY_FILTERS)
                  : navigation.navigate('SpecialtyBrowse')}
              />
            </Card>
          ) : (
            <Card>
              {shown.map(({ d, km }, i) => (
                <View key={d.userId}>
                  {i > 0 && <Hair />}
                  <DoctorListItem
                    doctor={d}
                    distanceKm={filters.withinKm != null || coords ? km ?? undefined : undefined}
                    onPress={() => { haptics.tap(); navigation.navigate('DoctorProfile', { userId: d.userId }) }}
                  />
                </View>
              ))}
            </Card>
          )}
        </Body>
      )}

      {sheetOpen && (
        <SearchFilterSheet
          title="Find a doctor"
          value={filters}
          onApply={setFilters}
          onClose={() => setSheetOpen(false)}
          toggles={TOGGLES}
          hasCoords={!!coords}
          onRequestLocation={request}
        />
      )}
    </Screen>
  )
}
