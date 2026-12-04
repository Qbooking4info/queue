/**
 * Daily consistency with a care plan, as a bar per day.
 *
 * Drawn with plain Views rather than SVG. At the width a phone gives this --
 * roughly 9px per bar over 30 days -- a vector path buys nothing, and keeping
 * it out means the chart renders in the hospital and ambulance apps too, which
 * do not carry react-native-svg.
 *
 * Three things this chart does that a default bar chart would not, each because
 * the honest reading demanded it:
 *
 *  1. A day that asked for nothing is drawn as a hairline on the baseline, not
 *     as a zero-height bar. A plan with one weekly task would otherwise look
 *     like six failures and one success every week. The legend names it.
 *
 *  2. A partly-kept day is drawn at its real fraction and in amber. Rounding it
 *     to "missed" is what makes a patient who took two of three doses feel the
 *     app is not watching, and rounding it to "kept" is a lie to their doctor.
 *
 *  3. The axis is fixed at 0-100%, never scaled to the data. An auto-scaled
 *     adherence chart makes a bad month look like a good one.
 */
import { useMemo } from 'react'
import { View, Pressable } from 'react-native'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { NUMS } from '../q/kit'
import { bucketSeries, type AdherenceSeries, type DayPoint } from '../../lib/carePlanAdherence'

interface Props {
  series: AdherenceSeries
  /** Bar height in px. 72 reads well on a card; 96 for a full screen. */
  height?: number
  /** Most bars to draw; longer windows are averaged into that many buckets. */
  maxBars?: number
  /** Called with the day a bar represents, for a screen that can show detail. */
  onSelectDay?: (day: DayPoint) => void
  /** The day currently singled out, drawn with a marker above it. */
  selectedDate?: string | null
  /** Hide the figures beneath, for a compact tile that states them itself. */
  hideFooter?: boolean
}

export function AdherenceChart({
  series, height = 72, maxBars = 30, onSelectDay, selectedDate, hideFooter,
}: Props) {
  const { theme: t } = useTheme()

  const bars = useMemo(() => bucketSeries(series.days, maxBars), [series.days, maxBars])
  const bucketed = bars.length < series.days.length

  // Colour carries meaning and only meaning: teal for a day fully kept, amber
  // for partly, rose for a day that asked and got nothing. The 80/15/5 rule in
  // the project's UI spec puts the whole of a chart's expressiveness in that
  // 5%, so nothing else here is coloured at all.
  const colourFor = (p: DayPoint) => {
    if (p.expected === 0) return t.q.line
    if (p.done >= p.expected) return t.q.green
    if (p.done === 0) return t.q.redFill
    return t.q.amberFill
  }

  return (
    <View>
      {/* The plot. The 50% guide is the only gridline: a chart this small gets
          unreadable with more, and 50% is the one level worth comparing against
          by eye. */}
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, right: 0, top: height / 2,
            height: 1, backgroundColor: t.q.line,
          }}
        />
        {bars.map(p => {
          const pct = p.pct ?? 0
          const isSelected = selectedDate != null && p.date === selectedDate
          // A kept day is drawn its full height; an empty day gets a 2px
          // hairline so the baseline stays continuous and the day is still
          // tappable.
          const barH = p.expected === 0 ? 2 : Math.max(3, Math.round((pct / 100) * height))
          return (
            <Pressable
              key={p.date}
              onPress={onSelectDay ? () => onSelectDay(p) : undefined}
              disabled={!onSelectDay}
              // The bar itself is only a few pixels wide; the touch target is
              // the full column height, which is the difference between a chart
              // you can interrogate and one you can only look at.
              style={{ flex: 1, height, justifyContent: 'flex-end' }}
              accessibilityRole={onSelectDay ? 'button' : undefined}
              accessibilityLabel={
                p.expected === 0
                  ? `${p.date}: nothing scheduled`
                  : `${p.date}: ${p.done} of ${p.expected} kept`
              }
            >
              <View
                style={{
                  height: barH,
                  borderRadius: 2,
                  backgroundColor: colourFor(p),
                  // The selected day is marked by opacity and a ring below,
                  // never by changing its colour -- the colour is the datum.
                  opacity: selectedDate && !isSelected ? 0.45 : 1,
                }}
              />
            </Pressable>
          )
        })}
      </View>

      {/* Date ends. Only two labels: a 30-bar axis cannot carry more without
          overlapping, and the middle dates are recoverable by tapping. */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={[{ fontSize: 10.5, color: t.q.ink60 }, NUMS]}>{shortDay(bars[0]?.date)}</Text>
        {bucketed && (
          <Text style={{ fontSize: 10.5, color: t.q.ink60 }}>
            {Math.ceil(series.days.length / bars.length)}-day averages
          </Text>
        )}
        <Text style={[{ fontSize: 10.5, color: t.q.ink60 }, NUMS]}>
          {bars.length > 1 ? shortDay(bars[bars.length - 1]?.date) : ''}
        </Text>
      </View>

      {!hideFooter && <ChartFooter series={series} />}
    </View>
  )
}

/**
 * The figures under the chart.
 *
 * "x of y days complete" rather than a bare percentage, because the percentage
 * alone cannot distinguish a 70% built from seven perfect days out of ten from
 * a 70% built from ten days at seven-tenths each -- and for adherence those are
 * different clinical pictures.
 */
function ChartFooter({ series }: { series: AdherenceSeries }) {
  const { theme: t } = useTheme()

  if (!series.activeDays) {
    return (
      <Text style={{ fontSize: 12.5, color: t.q.ink60, marginTop: 10 }}>
        Nothing was scheduled in this period.
      </Text>
    )
  }

  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 18 }}>
        <Figure label="Days complete" value={`${series.perfectDays}/${series.activeDays}`} />
        <Figure label="Doses kept" value={`${series.done}/${series.expected}`} />
        <Figure
          label="Streak"
          value={series.streak ? `${series.streak}d` : '—'}
          tone={series.streak >= 3 ? t.q.green : undefined}
        />
      </View>

      {/* The omission, stated. A graph that silently leaves tasks out is worse
          than one that admits to it, because the patient reads the gap as a
          lapse of their own. */}
      {series.unscheduled > 0 && (
        <Text style={{ fontSize: 11.5, color: t.q.ink60, lineHeight: 16 }}>
          {series.unscheduled === 1 ? '1 task is' : `${series.unscheduled} tasks are`} not in this
          chart — no day has been chosen for {series.unscheduled === 1 ? 'it' : 'them'} yet. Set a
          day and {series.unscheduled === 1 ? 'it' : 'they'} will be counted.
        </Text>
      )}
    </View>
  )
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const { theme: t } = useTheme()
  return (
    <View>
      <Text style={[{ fontSize: 17, fontWeight: '700', color: tone ?? t.q.ink }, NUMS]}>{value}</Text>
      <Text style={{ fontSize: 10.5, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase', color: t.q.ink60, marginTop: 2 }}>
        {label}
      </Text>
    </View>
  )
}

/** The legend, offered separately so a tile can leave it off. */
export function AdherenceLegend({ showRest = true }: { showRest?: boolean }) {
  const { theme: t } = useTheme()
  const items: { color: string; label: string }[] = [
    { color: t.q.green, label: 'All kept' },
    { color: t.q.amberFill, label: 'Some kept' },
    { color: t.q.redFill, label: 'None kept' },
  ]
  if (showRest) items.push({ color: t.q.line, label: 'Nothing due' })

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
      {items.map(i => (
        <View key={i.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: i.color }} />
          <Text style={{ fontSize: 11.5, color: t.q.ink60 }}>{i.label}</Text>
        </View>
      ))}
    </View>
  )
}

function shortDay(iso?: string): string {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
}
