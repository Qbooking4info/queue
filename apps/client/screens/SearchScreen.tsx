import { useState, useEffect, useCallback } from 'react'
import { View, ScrollView, ActivityIndicator } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { HospitalsMap } from '@queue/shared/components/map/HospitalsMap'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useLocation, distanceKm } from '@queue/shared/contexts/LocationContext'
import { HospitalCard, type DisplayHospital } from '@queue/shared/components/hospital/HospitalCard'
import { DoctorListItem } from '@queue/shared/components/doctor/DoctorListItem'
import { getHospitals, searchIndependentDoctors, type IndependentDoctor } from '@queue/shared/lib/api'
import { toDisplayHospital } from '@queue/shared/lib/adapters'
import { SkeletonCard } from '@queue/shared/components/ui/Skeleton'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, Hair, Seg, Chip, SearchField, IconBtn, Row, Empty, Mono,
} from '@queue/shared/components/q'
import { Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  SearchFilterSheet, EMPTY_FILTERS, activeFilterCount, describeFilters,
  type SearchFilters,
} from '@queue/shared/components/search/SearchFilterSheet'

type Mode = 'hospitals' | 'doctors'

// The two sides are not asking the same question: a hospital can be "open now"
// or take HMO, neither of which means anything for an independent doctor. Only
// these differ -- specialty, area, LGA and distance are the same question on
// both sides and live in the shared sheet.
const HOSPITAL_TOGGLES = [
  { key: 'open', label: 'Open now' },
  { key: 'virtual', label: 'Offers virtual care' },
  { key: 'hmo', label: 'Accepts HMO' },
  { key: 'emergency', label: 'Emergency slots' },
]

const DOCTOR_TOGGLES = [
  { key: 'virtual', label: 'Sees patients online' },
  { key: 'home_visit', label: 'Does home visits' },
]

const TOGGLE_LABELS: Record<string, string> = Object.fromEntries(
  [...HOSPITAL_TOGGLES, ...DOCTOR_TOGGLES].map(tg => [tg.key, tg.label]),
)

interface Props { navigation: any }

export function SearchScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { coords, request } = useLocation()

  const [mode, setMode] = useState<Mode>('hospitals')
  const [q, setQ] = useState('')
  // One set per mode. Switching tabs must not carry "Accepts HMO" over to a
  // doctor search where it means nothing, nor silently drop an area the patient
  // chose and will come back to.
  const [hFilters, setHFilters] = useState<SearchFilters>(EMPTY_FILTERS)
  const [dFilters, setDFilters] = useState<SearchFilters>(EMPTY_FILTERS)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [showMap, setShowMap] = useState(false)

  const [all, setAll] = useState<DisplayHospital[]>([])
  const [doctors, setDoctors] = useState<IndependentDoctor[]>([])
  const [loading, setLoading] = useState(true)
  const [docLoading, setDocLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const raw = await getHospitals()
      setAll(raw.map(toDisplayHospital))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (!coords) request() }, [])

  // Doctors are fetched server-side so the visit-type filter and the query go
  // through the same route the specialty flow uses, rather than being
  // reimplemented here against a half-loaded list.
  useEffect(() => {
    if (mode !== 'doctors') return
    let cancelled = false
    setDocLoading(true)
    searchIndependentDoctors({
      q: q.trim() || undefined,
      specialtyId: dFilters.specialtyId ?? undefined,
      visitType: dFilters.toggles.length === 1
        ? (dFilters.toggles[0] as 'virtual' | 'home_visit')
        : undefined,
      state: dFilters.state ?? undefined,
      city: dFilters.city ?? undefined,
    })
      .then(res => { if (!cancelled) setDoctors(res) })
      .finally(() => { if (!cancelled) setDocLoading(false) })
    return () => { cancelled = true }
  }, [mode, q, dFilters])

  const km = (h: DisplayHospital) =>
    coords && h.latitude != null && h.longitude != null
      ? distanceKm(coords, { latitude: h.latitude, longitude: h.longitude })
      : null

  const place = (v: string | null | undefined) => v?.trim().toLowerCase() ?? ''

  const results = all
    .map(h => ({ ...h, _km: km(h) }))
    .filter(h => {
      const needle = q.trim().toLowerCase()
      const matchesQuery = !needle ||
        h.name.toLowerCase().includes(needle) ||
        h.specialty.toLowerCase().includes(needle) ||
        h.services.some(s => s.toLowerCase().includes(needle))

      // Every toggle must hold, not any: a patient who asks for open now AND
      // accepts HMO wants both, and the old single-choice chip row could not
      // express that at all.
      const matchesToggles = hFilters.toggles.every(key =>
        key === 'virtual' ? h.virtual :
        key === 'open' ? h.tagType === 'open' :
        key === 'hmo' ? (h.hmo ?? []).length > 0 :
        key === 'emergency' ? (h.emergencySlots ?? 0) > 0 : true)

      const matchesState = !hFilters.state || place(h.state) === place(hFilters.state)
      const matchesCity = !hFilters.city || place(h.city) === place(hFilters.city)
      // `lga` is not on the hospital payload yet (migration 20261202000001);
      // city is checked as well so an LGA name that is also a city name still
      // narrows instead of emptying the list.
      const matchesLga = !hFilters.lga
        || place((h as { lga?: string | null }).lga) === place(hFilters.lga)
        || place(h.city) === place(hFilters.lga)

      // A hospital with no coordinates is excluded from a distance filter
      // rather than assumed near. It is still in the unfiltered list.
      const withinDistance = hFilters.withinKm == null
        || (h._km != null && h._km <= hFilters.withinKm)

      return matchesQuery && matchesToggles && matchesState && matchesCity
        && matchesLga && withinDistance
    })
    // Nearest first. A hospital with no coordinates sorts last rather than
    // being dropped -- it is still somewhere you can go.
    .sort((a, b) => {
      if (a._km != null && b._km != null) return a._km - b._km
      if (a._km != null) return -1
      if (b._km != null) return 1
      return a.name.localeCompare(b.name)
    })

  /**
   * The doctor list, with the parts the server cannot settle.
   *
   * A doctor has no position of their own -- theirs is wherever they practise --
   * so their distance is the nearest of their hospitals, computed from the
   * coords the search payload now carries.
   */
  const doctorResults = doctors
    .map(d => {
      const options = coords
        ? d.hospitals
            .filter(h => h.latitude != null && h.longitude != null)
            .map(h => distanceKm(coords, { latitude: h.latitude as number, longitude: h.longitude as number }))
        : []
      return { d, _km: options.length ? Math.min(...options) : null }
    })
    .filter(({ d, _km }) => {
      // Both toggles on means the server was given neither, so apply the union.
      if (dFilters.toggles.length === 2
        && !(d.acceptsDirectVirtual || d.acceptsDirectHomeVisit)) return false
      if (dFilters.lga) {
        const needle = place(dFilters.lga)
        const hit = d.hospitals.some(h =>
          place((h as { lga?: string | null }).lga) === needle || place(h.city) === needle)
        if (!hit) return false
      }
      if (dFilters.withinKm != null && (_km == null || _km > dFilters.withinKm)) return false
      return true
    })
    .sort((a, b) => {
      // Only sorted by distance when distance was asked for; otherwise the list
      // keeps the server's alphabetical order, which is what someone scanning
      // for a name expects.
      if (dFilters.withinKm == null) return 0
      return (a._km ?? Infinity) - (b._km ?? Infinity)
    })

  const mappable = results.filter(h => h.latitude != null && h.longitude != null)
  const mapCenter = coords
    ? { latitude: coords.latitude, longitude: coords.longitude }
    : mappable.length > 0
      ? { latitude: mappable[0].latitude!, longitude: mappable[0].longitude! }
      : { latitude: 6.5244, longitude: 3.3792 } // Lagos

  const showingHospitals = mode === 'hospitals'
  const count = showingHospitals ? results.length : doctorResults.length
  const filters = showingHospitals ? hFilters : dFilters
  const setFilters = showingHospitals ? setHFilters : setDFilters
  const filterCount = activeFilterCount(filters)
  const applied = describeFilters(filters, TOGGLE_LABELS)
  // The map only means something for hospitals: independent doctors carry no
  // coordinates, so a map of them is always empty.
  const mapping = showingHospitals && showMap

  return (
    <Screen>
      <AppBar
        large title="Find care"
        right={showingHospitals
          ? <IconBtn
              name={mapping ? 'list-outline' : 'map-outline'}
              label={mapping ? 'Show the list' : 'Show the map'}
              onPress={() => { haptics.tap(); setShowMap(m => !m) }}
            />
          : undefined}
      />

      <SearchField
        value={q} onChangeText={setQ}
        placeholder={showingHospitals ? 'Search hospitals or doctors' : 'Doctor name or specialty…'}
      />

      <Seg<Mode>
        value={mode} onChange={m => { haptics.tap(); setMode(m) }}
        options={[{ key: 'hospitals', label: 'Hospitals' }, { key: 'doctors', label: 'Doctors' }]}
      />

      {/* The way in, plus what is applied. The old row held four single-choice
          chips and could not express "open now AND accepts HMO", let alone a
          specialty, an area and a distance. */}
      <ScrollView
        horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center' }}
        style={{ flexGrow: 0 }}>
        <Pressable
          onPress={() => { haptics.tap(); setSheetOpen(true) }}
          accessibilityRole="button"
          accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} applied` : 'Filters'}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 6,
            minHeight: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
            borderColor: filterCount > 0 ? t.q.primary : t.q.line,
            backgroundColor: filterCount > 0 ? t.q.sel : 'transparent',
          }}
        >
          <Ionicons name="options-outline" size={15} color={filterCount > 0 ? t.q.primary : t.q.ink70} />
          <Text style={{ fontSize: 13.5, fontWeight: '600', color: filterCount > 0 ? t.q.primary : t.q.ink70 }}>
            Filters
          </Text>
          {filterCount > 0 && <Mono size={11.5} weight="700" color={t.q.primary}>{filterCount}</Mono>}
        </Pressable>

        {applied.map(label => (
          <Chip key={label} label={label} on onPress={() => { haptics.tap(); setSheetOpen(true) }} />
        ))}
        {filterCount > 0 && (
          <Chip label="Clear" icon="close-outline"
            onPress={() => { haptics.tap(); setFilters(EMPTY_FILTERS) }} />
        )}
      </ScrollView>

      {mapping ? (
        <HospitalsMap
          style={{ flex: 1, borderRadius: 16, marginHorizontal: 16, marginBottom: 16 }}
          initialRegion={{ ...mapCenter, latitudeDelta: 0.15, longitudeDelta: 0.15 }}
          showsUserLocation={!!coords}
          markers={mappable.map(h => ({
            id: String(h.id), latitude: h.latitude!, longitude: h.longitude!,
            title: h.name, subtitle: h.specialty,
          }))}
          onMarkerPress={id => {
            const h = mappable.find(m => String(m.id) === id)
            if (h) navigation.navigate('HospitalProfile', { hospital: h })
          }}
        />
      ) : (
        <Body>
          {!(loading || docLoading) && (
            <View style={{ flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 }}>
              <Text style={{ flex: 1, fontSize: 12, color: t.q.ink60 }}>
                {count} {showingHospitals
                  ? `${count === 1 ? 'hospital' : 'hospitals'}${coords ? ', nearest first' : ''}`
                  : count === 1 ? 'doctor' : 'doctors'}
              </Text>
            </View>
          )}

          {showingHospitals ? (
            loading ? (
              <View style={{ marginHorizontal: 16, gap: 12 }}><SkeletonCard /><SkeletonCard /><SkeletonCard /></View>
            ) : (
              <>
                <Card>
                  <Row icon="grid-outline" title="Browse by specialty"
                    sub="Cardiology, paediatrics, ENT and the rest" chevron
                    onPress={() => { haptics.tap(); navigation.navigate('SpecialtyBrowse') }} />
                </Card>
                <View style={{ height: 12 }} />
                {results.length === 0 ? (
                  <Card>
                    <Empty icon="business-outline" title="No hospitals match that"
                      body={q.trim() ? `Nothing matches “${q.trim()}”.` : 'Try clearing the filter.'}
                      action={filterCount > 0 ? 'Clear the filters' : undefined}
                      onAction={() => setFilters(EMPTY_FILTERS)} />
                  </Card>
                ) : (
                  <Card>
                    {results.map((h, i) => (
                      <View key={String(h.id)}>
                        {i > 0 && <Hair />}
                        <HospitalCard hospital={h} distanceKm={h._km}
                          onPress={() => { haptics.tap(); navigation.navigate('HospitalProfile', { hospital: h }) }} />
                      </View>
                    ))}
                  </Card>
                )}
              </>
            )
          ) : docLoading ? (
            <ActivityIndicator color={t.q.primary} style={{ marginTop: 40 }} />
          ) : doctorResults.length === 0 ? (
            <Card>
              <Empty icon="medkit-outline" title="No doctors match that"
                body={filterCount > 0
                  ? 'Nothing fits every filter. Widening the distance or the area usually helps most.'
                  : q.trim() ? `Nothing matches “${q.trim()}”.` : 'Try a specialty instead.'}
                action={filterCount > 0 ? 'Clear the filters' : 'Browse by specialty'}
                onAction={() => filterCount > 0
                  ? setFilters(EMPTY_FILTERS)
                  : navigation.navigate('SpecialtyBrowse')} />
            </Card>
          ) : (
            <Card>
              {doctorResults.map(({ d, _km }, i) => (
                <View key={d.userId}>
                  {i > 0 && <Hair />}
                  <DoctorListItem
                    doctor={d}
                    distanceKm={_km ?? undefined}
                    onPress={() => { haptics.tap(); navigation.navigate('DoctorProfile', { userId: d.userId }) }} />
                </View>
              ))}
            </Card>
          )}
        </Body>
      )}

      {sheetOpen && (
        <SearchFilterSheet
          title={showingHospitals ? 'Find a hospital' : 'Find a doctor'}
          value={filters}
          onApply={setFilters}
          onClose={() => setSheetOpen(false)}
          // Specialty narrows doctors. For a hospital it is a property of the
          // doctors inside it, and "Browse by specialty" already exists above
          // the list as its own route.
          showSpecialty={!showingHospitals}
          toggles={showingHospitals ? HOSPITAL_TOGGLES : DOCTOR_TOGGLES}
          hasCoords={!!coords}
          onRequestLocation={request}
        />
      )}
    </Screen>
  )
}
