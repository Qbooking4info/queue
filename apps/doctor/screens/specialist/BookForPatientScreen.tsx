/**
 * "Book a patient in" -- the doctor side of booking by Patient ID.
 *
 * Shares the flow with the hospital app and passes `asDoctor`, so no doctor
 * picker is shown: the server books the caller's own clinic and refuses any
 * other doctor id. Departments are not offered either -- the booking inherits
 * the doctor's own clinic server-side, which is the only one they could use.
 *
 * This is the cold-start companion to the follow-up button on the consult
 * screen: that one needs an appointment to hang off, which is no help when a
 * patient telephones, or when the doctor is told at the end of a ward round to
 * see somebody next week.
 */
import {
  BookForPatientFlow,
} from '@queue/shared/components/booking/BookForPatientFlow'

interface Props { navigation: any }

export function BookForPatientScreen({ navigation }: Props) {
  return (
    <BookForPatientFlow
      asDoctor
      onBack={() => navigation.goBack()}
    />
  )
}
