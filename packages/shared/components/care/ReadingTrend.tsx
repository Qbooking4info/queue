/**
 * One measure's readings over time, as a line against its ordinary range.
 *
 * SVG here, unlike the adherence chart: a trend is about the shape between the
 * points, and a line is the only mark that shows it. Only the patient and
 * doctor apps import this, and both already carry react-native-svg.
 *
 * What the chart is careful about:
 *
 *  - The shaded band is the ordinary range, drawn behind the line, so "is this
 *    normal" is answered by looking rather than by reading a number. It is
 *    labelled as a usual range, never as a target: this app does not set
 *    clinical targets.
 *  - Blood pressure plots both numbers. Plotting systolic alone and calling it
 *    "blood pressure" is the single most common way these charts mislead.
 *  - The y-axis includes the whole band plus the data, and never less. An axis
 *    cropped to the data makes a 2 mmHg wobble look like a crisis.
 *  - Points are spaced by DATE, not by index. Evenly spacing irregular readings
 *    hides the gap where somebody stopped measuring for a fortnight, which is
 *    exactly the thing a doctor is looking for.
 */
import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect, Circle, Line, Text as SvgText } from 'react-native-svg'
import { Text } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { NUMS } from '../q/kit'
import {
  MEASURES, inBandUnit, formatReading, trendOf, unitLabel,
  type Reading, type MeasureKind,
} from '../../lib/readings'

interface Props {
  kind: MeasureKind
  series: Reading[]
  height?: number
  width: number
  /** Leave the figures off, for a caller that prints its own. */
  hideFooter?: boolean
}

const PAD = { left: 34, right: 8, top: 10, bottom: 18 }

export function ReadingTrend({ kind, series, height = 150, width, hideFooter }: Props) {
  const { theme: t } = useTheme()
  const m = MEASURES[kind]

  const plot = useMemo(() => {
    if (series.length === 0) return null

    const w = Math.max(80, width - PAD.left - PAD.right)
    const h = Math.max(40, height - PAD.top - PAD.bottom)

    // Values in band units, so a mmol/L reading sits correctly against an
    // mg/dL band.
    const prim = series.map(r => inBandUnit(r))
    const sec = kind === 'bp' ? series.map(r => Number(r.value2 ?? 0)) : []

    const all = [...prim, ...sec, m.normal.lo, m.normal.hi]
    let lo = Math.min(...all)
    let hi = Math.max(...all)
    // A flat series would otherwise give a zero-height axis and divide by zero.
    if (hi - lo < 1) { hi = hi + 1; lo = lo - 1 }
    const padY = (hi - lo) * 0.1
    lo -= padY
    hi += padY

    const t0 = new Date(series[0].taken_at).getTime()
    const t1 = new Date(series[series.length - 1].taken_at).getTime()
    const span = Math.max(1, t1 - t0)

    const x = (r: Reading) => PAD.left + ((new Date(r.taken_at).getTime() - t0) / span) * w
    const y = (v: number) => PAD.top + h - ((v - lo) / (hi - lo)) * h

    const pathOf = (vals: number[]) =>
      vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(series[i]).toFixed(1)},${y(v).toFixed(1)}`).join(' ')

    return {
      w, h, lo, hi, x, y,
      primPath: pathOf(prim),
      secPath: sec.length ? pathOf(sec) : null,
      prim, sec,
      bandTop: y(Math.min(hi, m.normal.hi)),
      bandBottom: y(Math.max(lo, m.normal.lo)),
    }
  }, [series, kind, width, height, m])

  if (!plot) {
    return (
      <View style={{ paddingVertical: 18 }}>
        <Text style={{ fontSize: 13, color: t.q.ink60 }}>
          No {m.label.toLowerCase()} recorded yet. The first one you enter starts the chart.
        </Text>
      </View>
    )
  }

  // One reading is a dot, not a line, and saying so beats drawing a
  // single-point "trend".
  const single = series.length === 1
  const trend = trendOf(series)
  const latest = series[series.length - 1]
  // Weight has no population normal, so its band would shade the whole plot.
  const showBand = !(m.normal.lo <= 1 && m.normal.hi >= 400)

  return (
    <View>
      <Svg width={width} height={height}>
        {showBand && (
          <Rect
            x={PAD.left}
            y={plot.bandTop}
            width={plot.w}
            height={Math.max(1, plot.bandBottom - plot.bandTop)}
            fill={t.q.greenBg}
          />
        )}

        {/* Axis labels at the extremes only. A phone-width chart with five
            gridlines is five numbers nobody reads. */}
        <Line x1={PAD.left} y1={PAD.top + plot.h} x2={width - PAD.right} y2={PAD.top + plot.h}
          stroke={t.q.line} strokeWidth={1} />
        <SvgText x={2} y={PAD.top + 4} fontSize={9} fill={t.q.ink60}>{round(plot.hi)}</SvgText>
        <SvgText x={2} y={PAD.top + plot.h} fontSize={9} fill={t.q.ink60}>{round(plot.lo)}</SvgText>

        {!single && (
          <>
            <Path d={plot.primPath} stroke={t.q.primary} strokeWidth={2} fill="none"
              strokeLinejoin="round" strokeLinecap="round" />
            {plot.secPath && (
              // Diastolic in the same hue, lighter and dashed: a second colour
              // would read as a different kind of thing, when it is the same
              // measurement's other half.
              <Path d={plot.secPath} stroke={t.q.teal} strokeWidth={1.5} fill="none"
                strokeDasharray="3,3" strokeLinejoin="round" opacity={0.8} />
            )}
          </>
        )}

        {/* Every reading is a point, even on a line: a doctor asking "how many
            times did they actually measure" needs to be able to count them. */}
        {plot.prim.map((v, i) => (
          <Circle key={`p${i}`} cx={plot.x(series[i])} cy={plot.y(v)} r={single ? 4 : 2.5}
            fill={t.q.primary} />
        ))}
        {plot.sec.map((v, i) => (
          <Circle key={`s${i}`} cx={plot.x(series[i])} cy={plot.y(v)} r={2} fill={t.q.teal} opacity={0.8} />
        ))}
      </Svg>

      {!hideFooter && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Text style={[{ fontSize: 19, fontWeight: '700', color: t.q.ink }, NUMS]}>
              {formatReading(latest)}
            </Text>
            <Text style={{ fontSize: 11.5, color: t.q.ink60 }}>
              latest · {series.length} reading{series.length === 1 ? '' : 's'}
            </Text>
          </View>

          {trend && (
            <Text style={{ fontSize: 12, color: t.q.ink60 }}>
              {trend.direction === 'flat'
                ? 'Steady over this period.'
                : `${trend.direction === 'up' ? 'Up' : 'Down'} about ${round(Math.abs(trend.delta))} ${unitLabel(m.unit)} over this period.`}
            </Text>
          )}

          {showBand && (
            <Text style={{ fontSize: 11, color: t.q.ink60 }}>
              Shaded band is the usual range ({round(m.normal.lo)}–{round(m.normal.hi)} {unitLabel(m.unit)}).
              It is not a target set for you — your clinic decides that.
            </Text>
          )}
        </View>
      )}
    </View>
  )
}

/** One decimal where it matters, none where it would be noise. */
function round(v: number): string {
  return Math.abs(v) >= 20 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toString()
}
