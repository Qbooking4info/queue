/**
 * Picking a time of day, as a grid of real times rather than a text field.
 *
 * There was no time picker anywhere in the apps -- `FollowUpModal` says so in
 * as many words and books the day without one. A native wheel would mean a new
 * dependency and three platform behaviours (iOS wheel, Android dialog, web
 * input) to keep in step; a grid of chips is one behaviour everywhere, reads at
 * a glance, and suits what is actually being chosen here: a slot in a clinic
 * day, not an arbitrary instant.
 *
 * "Earliest available" is kept as a first-class choice rather than being what
 * you get for leaving the field alone. On the hospital side it means something
 * precise -- take the first open slot on that doctor's day -- and a desk
 * booking three weeks out often has no reason to prefer 10:30 over 10:00.
 */
import { View } from 'react-native'
import { Text } from '../ui/Typography'
import { Chip, CardLabel } from '../q'
import { useTheme } from '../../contexts/ThemeContext'

export interface TimePickerProps {
  /** 'HH:MM', or null for "earliest available". */
  value: string | null
  onChange: (time: string | null) => void
  /** Hidden when the caller has no notion of an automatic slot. */
  allowEarliest?: boolean
  /** Inclusive start and exclusive end of the grid, in whole hours. */
  fromHour?: number
  toHour?: number
  /** Minutes between offered times. */
  stepMinutes?: number
  label?: string
  hint?: string
}

function times(fromHour: number, toHour: number, stepMinutes: number): string[] {
  const out: string[] = []
  for (let m = fromHour * 60; m < toHour * 60; m += stepMinutes) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  return out
}

/** "9:00 am" -- how the time gets said out loud at a desk. */
export function prettyTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm
  const suffix = h < 12 ? 'am' : 'pm'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`
}

export function TimePicker({
  value, onChange, allowEarliest = true,
  fromHour = 8, toHour = 18, stepMinutes = 30,
  label = 'Time', hint,
}: TimePickerProps) {
  const { theme: t } = useTheme()
  const slots = times(fromHour, toHour, stepMinutes)

  return (
    <View style={{ gap: 8 }}>
      <CardLabel>{label}</CardLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {allowEarliest && (
          <Chip label="Earliest" on={value == null} onPress={() => onChange(null)} />
        )}
        {slots.map(s => (
          <Chip key={s} label={prettyTime(s)} on={value === s} onPress={() => onChange(s)} />
        ))}
      </View>
      {!!hint && (
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>{hint}</Text>
      )}
    </View>
  )
}
