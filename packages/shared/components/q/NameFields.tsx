import { View } from 'react-native'
import { Field } from './kit'
import { type PersonName } from '../../lib/personName'

export * from '../../lib/personName'

/**
 * The three name boxes every registration flow shows, so all four apps ask for a
 * name the same way. The helpers (composeName, nameProblem, splitName) live in
 * lib/personName.ts and are re-exported above, so importing from '@queue/shared/components/q'
 * still gets you the whole set.
 *
 * Middle name is optional, and says so. Nothing else is: a record with no surname
 * is not a record.
 */
export function NameFields({ value, onChange, editable = true }: {
  value: PersonName
  onChange: (next: PersonName) => void
  editable?: boolean
}) {
  const set = (k: keyof PersonName) => (text: string) => onChange({ ...value, [k]: text })
  return (
    <View style={{ gap: 12 }}>
      {/* Side by side: these two are short, and splitting the row keeps the form
          the same height it was when it asked for one name. */}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label="First name" value={value.first} onChangeText={set('first')}
            editable={editable} autoCapitalize="words" autoComplete="given-name"
            textContentType="givenName" placeholder="Adaeze" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Last name" value={value.last} onChangeText={set('last')}
            editable={editable} autoCapitalize="words" autoComplete="family-name"
            textContentType="familyName" placeholder="Okonkwo" />
        </View>
      </View>
      <Field label="Middle name (optional)" value={value.middle} onChangeText={set('middle')}
        editable={editable} autoCapitalize="words" autoComplete="additional-name"
        textContentType="middleName" placeholder="Chidinma" />
    </View>
  )
}
