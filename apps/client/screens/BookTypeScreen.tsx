import { useState } from 'react'
import { View } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, ChoiceCard, Btn, BottomBar,
} from '@queue/shared/components/q'

/**
 * Book care -- the kind first.
 *
 * The new first step of booking. Until now every booking started in the
 * hospital search, which quietly assumed the answer to a question nobody had
 * asked: that care means going somewhere. A patient who wanted a video call or
 * a doctor at the house had to work out for themselves that the route ran
 * through a hospital list.
 *
 * The four kinds do not share a flow, which is the reason this is a screen of
 * its own rather than a segmented control on the search. Each one leads
 * somewhere structurally different -- a queue booking, a live consultation, a
 * home visit request, a caregiver request -- so the choice has to be made
 * before any of the later questions make sense. The subtitle says so, because
 * a patient who picks wrongly has to come all the way back.
 */

type Kind = 'hospital' | 'online' | 'home' | 'caregiver'

/**
 * `from` is the lowest fee a patient could pay for that kind, not a quote.
 *
 * Hard-coded here on purpose. These are the figures the design shows, and they
 * exist to let someone rule a kind out before spending four screens on it. The
 * real price comes from the hospital's own service list later in the flow and
 * is the only one ever charged, which is why every label here is prefixed
 * "From" and the screen says the price is confirmed before payment.
 *
 * When the fee tables are queryable per city this should read from them. Until
 * then a wrong-looking "From" is better than no signal at all, and the one
 * place it could mislead -- the caregiver day rate -- is stated as a day rate.
 */
const KINDS: { kind: Kind; icon: React.ComponentProps<typeof ChoiceCard>['icon']; title: string; sub: string; from: string }[] = [
  {
    kind: 'hospital',
    icon: 'business-outline',
    title: 'At the hospital',
    sub: 'Visit a clinic and hold your place in the queue',
    from: 'From ₦7,500',
  },
  {
    kind: 'online',
    icon: 'videocam-outline',
    title: 'Online consultation',
    sub: 'Video, audio or chat with a doctor',
    from: 'From ₦3,500',
  },
  {
    kind: 'home',
    icon: 'home-outline',
    title: 'Home visit',
    sub: 'A doctor comes to your address',
    from: 'From ₦12,000',
  },
  {
    kind: 'caregiver',
    icon: 'heart-outline',
    // The handoff's copy for this one read "A vetted nurse or carer for support
    // at home". Queue does not vet anybody: a caregiver signs themselves up and
    // their verification state stays `unverified` until something real checks
    // them. Promising a vetted carer for a relative after surgery is the single
    // most costly claim this app could make falsely, so the word is gone and
    // the screen below says plainly who has and has not been checked.
    title: 'Request a caregiver',
    sub: 'A nurse or carer for support at home',
    from: 'From ₦15,000 a day',
  },
]

export function BookTypeScreen({ navigation }: { navigation: any }) {
  const { theme: t } = useTheme()
  const [kind, setKind] = useState<Kind>('hospital')

  function go() {
    haptics.tap()
    switch (kind) {
      // The existing booking flow, which starts at the hospital search and
      // already carries the queue, clinic and payment steps.
      case 'hospital':   navigation.navigate('BookingFlow'); break
      case 'online':     navigation.navigate('VirtualCare'); break
      case 'home':       navigation.navigate('DirectBooking'); break
      case 'caregiver':  navigation.navigate('RequestCaregiver'); break
    }
  }

  return (
    <Screen>
      <AppBar title="Book care" onBack={() => navigation.goBack()} />
      <Body>
        <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 16, gap: 6 }}>
          <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', letterSpacing: -0.3, color: t.q.ink }}>
            What kind of care do you need?
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink60 }}>
            Pick one. The next steps change with your choice.
          </Text>
        </View>

        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Kind of care"
          style={{ paddingHorizontal: 16, gap: 10 }}>
          {KINDS.map(k => (
            <ChoiceCard
              key={k.kind}
              icon={k.icon}
              title={k.title}
              sub={k.sub}
              meta={k.from}
              selected={kind === k.kind}
              onPress={() => { haptics.tap(); setKind(k.kind) }}
            />
          ))}
        </View>

        {/* Said once, here, rather than on each card: every figure above is a
            floor, and the hospital's own price list decides the real one. */}
        <Text style={{ paddingHorizontal: 18, paddingTop: 14, fontSize: 12, lineHeight: 17, color: t.q.ink60 }}>
          Prices start from these amounts and vary by hospital. You see the exact price before you pay.
        </Text>
      </Body>

      <BottomBar>
        <Btn grow label="Continue" onPress={go} />
      </BottomBar>
    </Screen>
  )
}
