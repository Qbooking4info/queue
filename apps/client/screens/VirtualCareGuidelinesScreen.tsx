/**
 * What a virtual consultation can and cannot do, and what the doctor on the
 * other end is held to.
 *
 * This exists because a video call looks like a cheaper, faster version of a
 * hospital visit and is not one. A patient who books one expecting a diagnosis
 * for chest pain, or a prescription for a controlled drug, meets the limit
 * halfway through a consultation they have already paid for -- and reads the
 * doctor's refusal as the doctor being difficult rather than as the rule it is.
 * Said beforehand, the same refusal is something they were told to expect.
 *
 * Deliberately two-sided. "Limitations" alone reads as the platform covering
 * itself; the second half is what the patient is entitled to demand, which is
 * the part that makes the first half fair.
 *
 * Not legal copy and not a consent form -- nothing here is presented as
 * something the patient agrees to by reading it. It is what the Nigerian
 * practice this is modelled on actually permits, and where a figure or a rule
 * would be invented rather than stated, it is left out. Specifically absent:
 * any claim about MDCN telemedicine rules, NDPR wording, or a retention period,
 * none of which I can state accurately from here. Those want a clinician and
 * somebody legal, and a placeholder that looks authoritative is worse than a
 * gap -- see the note at the foot of the screen.
 */
import { View } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import {
  Screen, AppBar, Body, Card, Hair, SectionHead, Notice,
} from '@queue/shared/components/q'

interface Props { navigation: any }

interface Item {
  icon: React.ComponentProps<typeof Ionicons>['name']
  title: string
  body: string
}

/** What a consultation over a phone genuinely cannot reach. */
const LIMITS: Item[] = [
  {
    icon: 'hand-left-outline',
    title: 'Nobody can examine you',
    body: 'A doctor cannot feel your abdomen, listen to your chest, take your blood pressure or look in your ear down a video call. Where the answer depends on an examination, you will be asked to come in.',
  },
  {
    icon: 'warning-outline',
    title: 'Not for an emergency',
    body: 'Chest pain, difficulty breathing, heavy bleeding, a severe injury, fainting, a seizure, or a sick child who will not feed or wake — go to a hospital or call an ambulance. Do not wait in a queue for a video call.',
  },
  {
    icon: 'medkit-outline',
    title: 'Some medicines cannot be prescribed',
    body: 'A doctor you have not examined will not prescribe controlled medicines, and may decline anything that needs monitoring or a baseline test first. Repeat prescriptions for a condition they already manage are the usual case.',
  },
  {
    icon: 'document-text-outline',
    title: 'Tests and scans still happen in person',
    body: 'A doctor can order bloods or a scan during a virtual visit, but you go somewhere to have them done, and the results are reviewed afterwards.',
  },
  {
    icon: 'cellular-outline',
    title: 'The line can fail',
    body: 'If the connection is too poor to continue, the doctor will say so and the visit is rescheduled or refunded rather than rushed. Turning your camera off often rescues a bad line — the consultation carries on by voice.',
  },
]

/** What the patient is entitled to expect, and can complain about if absent. */
const DUTIES: Item[] = [
  {
    icon: 'id-card-outline',
    title: 'You are told who you are speaking to',
    body: 'The doctor gives their name and their field at the start. Their registration details are on their profile in the app before you book.',
  },
  {
    icon: 'lock-closed-outline',
    title: 'It is private, and recorded only in your notes',
    body: 'The call is not recorded. What the doctor writes afterwards goes into your record in this app, where you can read it. They should be somewhere private and alone, and you are entitled to ask who else is in the room.',
  },
  {
    icon: 'help-circle-outline',
    title: 'You are told when it is not enough',
    body: 'If the problem cannot be settled over a call, the doctor must say so and tell you where to go. Being referred onward is the consultation working, not failing.',
  },
  {
    icon: 'clipboard-outline',
    title: 'You get it in writing',
    body: 'A summary, any prescription, and anything you were asked to do appear in the app after the visit. Ask during the call if something is missing.',
  },
  {
    icon: 'chatbubbles-outline',
    title: 'You can raise it if something was wrong',
    body: 'Support is in More → Help, and a complaint about a specific visit should name the appointment reference so it can be traced.',
  },
]

function List({ items }: { items: Item[] }) {
  const { theme: t } = useTheme()
  return (
    <Card>
      {items.map((item, i) => (
        <View key={item.title}>
          {i > 0 && <Hair />}
          <View style={{ flexDirection: 'row', gap: 12, padding: 14 }}>
            <Ionicons name={item.icon} size={18} color={t.q.ink60} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={{ fontSize: 14.5, fontWeight: '700', color: t.q.ink }}>{item.title}</Text>
              <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink70 }}>{item.body}</Text>
            </View>
          </View>
        </View>
      ))}
    </Card>
  )
}

export function VirtualCareGuidelinesScreen({ navigation }: Props) {
  const { theme: t } = useTheme()

  return (
    <Screen>
      <AppBar title="How virtual care works" onBack={() => navigation.goBack()} />
      <Body>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 6 }}>
          <Text style={{ fontSize: 13.5, lineHeight: 20, color: t.q.ink70 }}>
            A video consultation is a real consultation with a real doctor, and it reaches
            most of what a first visit reaches. It does not reach everything. Worth two
            minutes before you book.
          </Text>
        </View>

        {/* Emergencies first and in red, because it is the only item here where
            reading the rest too slowly is the harm. */}
        <View style={{ paddingHorizontal: 18, paddingBottom: 4 }}>
          <Notice tone="red" icon="alert-circle-outline">
            If this is an emergency, do not book a call. Go to a hospital, or open SOS on the
            home screen for an ambulance.
          </Notice>
        </View>

        <SectionHead title="What it cannot do" calm />
        <List items={LIMITS} />

        <SectionHead title="What the doctor owes you" calm />
        <List items={DUTIES} />

        <View style={{ padding: 20, paddingTop: 14 }}>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            This is a plain-language summary of how consultations on Queue are meant to run.
            It is not medical or legal advice, and it does not replace what your own doctor
            tells you. Your doctor is also bound by the rules of their professional body.
          </Text>
        </View>
      </Body>
    </Screen>
  )
}
