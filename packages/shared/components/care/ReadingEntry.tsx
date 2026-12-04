/**
 * Entering a reading, inline, in as few taps as the measure allows.
 *
 * This control exists inside the floating prompt, which means it has to work
 * while the patient is standing over a glucometer with one hand free. So:
 *
 *  - the keypad is numeric and opens on mount, because every single field here
 *    is a number and asking for a tap to focus it is a tap wasted;
 *  - blood pressure's two fields advance automatically, since "120" then "80"
 *    is how the number is read off the cuff and a Next button in between is a
 *    thing to hunt for;
 *  - a value well outside the ordinary range asks "is that right?" instead of
 *    refusing it. A refusal would discard the one reading that mattered most;
 *  - the unit is only offered where a patient genuinely has two (blood sugar),
 *    and defaults to the Nigerian clinical one.
 */
import { useEffect, useRef, useState } from 'react'
import { View, Pressable, type TextInput as RNTextInput } from 'react-native'
import { Text, TextInput } from '../ui/Typography'
import { useTheme } from '../../contexts/ThemeContext'
import { MONO, NUMS } from '../q/kit'
import { MEASURES, needsConfirming, unitLabel, type MeasureKind } from '../../lib/readings'

export interface ReadingValue {
  value: number | null
  value2: number | null
  unit: string
}

interface Props {
  kind: MeasureKind
  value: ReadingValue
  onChange: (v: ReadingValue) => void
  /** Focus the first field as soon as this mounts. */
  autoFocus?: boolean
  /** Show the measure's technique hint under the fields. */
  showHint?: boolean
  onSubmit?: () => void
}

export function ReadingEntry({ kind, value, onChange, autoFocus, showHint = true, onSubmit }: Props) {
  const { theme: t } = useTheme()
  const m = MEASURES[kind]
  const second = useRef<RNTextInput | null>(null)
  const [raw, setRaw] = useState<Record<string, string>>({})

  useEffect(() => {
    // The unit has to be a legal one for this measure before anything is
    // entered, or the first save fails a CHECK the patient cannot see.
    if (!m.units.includes(value.unit)) onChange({ ...value, unit: m.unit })
  }, [kind])

  const warning = value.value != null ? needsConfirming(kind, value.value, value.unit) : null

  /**
   * Kept as text while typing, parsed on every change.
   *
   * Storing only the number would fight the keyboard: "36." has no numeric
   * value, so a controlled field backed by a number erases the decimal point
   * the instant it is typed, and a temperature becomes impossible to enter.
   */
  const setField = (key: 'value' | 'value2', text: string) => {
    const dp = m.fields.find(f => f.key === key)?.dp ?? 0
    const cleaned = dp === 0
      ? text.replace(/[^0-9]/g, '')
      : text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')
    setRaw(r => ({ ...r, [key]: cleaned }))
    const n = cleaned === '' ? null : Number(cleaned)
    onChange({ ...value, [key]: Number.isFinite(n as number) ? n : null } as ReadingValue)

    // Systolic is three digits for anybody this app will ever see; moving on
    // then is right far more often than it is wrong, and the patient can tap
    // back.
    if (key === 'value' && kind === 'bp' && cleaned.length === 3) second.current?.focus()
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        {m.fields.map((f, i) => (
          <View key={f.key} style={{ flex: 1 }}>
            <Text style={{ fontSize: 10.5, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', color: t.q.ink60, marginBottom: 5 }}>
              {f.label}
            </Text>
            <TextInput
              ref={i === 1 ? second : undefined}
              value={raw[f.key] ?? (value[f.key] != null ? String(value[f.key]) : '')}
              onChangeText={text => setField(f.key, text)}
              placeholder={f.placeholder}
              placeholderTextColor={t.q.ink60}
              // decimal-pad, not numeric: numeric offers a comma on some Android
              // keyboards, and "36,8" parses as NaN.
              keyboardType={f.dp === 0 ? 'number-pad' : 'decimal-pad'}
              autoFocus={autoFocus && i === 0}
              returnKeyType={i === m.fields.length - 1 ? 'done' : 'next'}
              onSubmitEditing={() => (i === 0 && m.fields.length > 1 ? second.current?.focus() : onSubmit?.())}
              maxLength={f.dp === 0 ? 3 : 6}
              style={{
                borderWidth: 1, borderColor: t.q.line, backgroundColor: t.q.field,
                borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11,
                // Mono and tabular: a reading the patient is checking against a
                // device display should line up digit for digit with it.
                fontFamily: MONO, fontSize: 22, fontWeight: '700', color: t.q.ink,
                ...NUMS,
              }}
              accessibilityLabel={`${m.label}, ${f.label}`}
            />
          </View>
        ))}

        {/* The unit. Static text where there is no choice, so it never reads as
            a control that does nothing when tapped. */}
        {m.units.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 6, paddingBottom: 11 }}>
            {m.units.map(u => {
              const on = value.unit === u
              return (
                <Pressable
                  key={u}
                  onPress={() => onChange({ ...value, unit: u })}
                  style={{
                    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9,
                    backgroundColor: on ? t.q.sel : 'transparent',
                    borderWidth: 1, borderColor: on ? 'transparent' : t.q.line,
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: on ? t.q.primary : t.q.ink60 }}>
                    {unitLabel(u)}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        ) : (
          <Text style={{ fontSize: 13, fontWeight: '600', color: t.q.ink60, paddingBottom: 15 }}>
            {unitLabel(m.unit)}
          </Text>
        )}
      </View>

      {/* The check, phrased as a question. It does not block the save -- a
          genuinely alarming reading is exactly the one that must be recordable. */}
      {warning && (
        <View style={{ flexDirection: 'row', gap: 8, backgroundColor: t.q.amberBg, borderRadius: 10, padding: 10 }}>
          <Text style={{ flex: 1, fontSize: 12.5, color: t.q.amber, lineHeight: 17 }}>
            {warning} You can still save it.
          </Text>
        </View>
      )}

      {showHint && !warning && (
        <Text style={{ fontSize: 11.5, color: t.q.ink60, lineHeight: 16 }}>{m.hint}</Text>
      )}
    </View>
  )
}

/** A fresh, empty value for one measure, with its default unit already set. */
export function emptyReading(kind: MeasureKind): ReadingValue {
  return { value: null, value2: null, unit: MEASURES[kind].unit }
}
