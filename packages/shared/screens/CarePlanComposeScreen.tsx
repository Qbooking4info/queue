import { useState } from 'react'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { Alert } from '../contexts/AlertContext'
import { useTheme } from '../contexts/ThemeContext'
import { haptics } from '../lib/haptics'
import { fmtLocalDate } from '../lib/format'
import { createCarePlan } from '../lib/api'
import {
  CarePlanFields, emptyDraft, endsOnFor, durationText, toCreateTasks, draftProblem,
  filledTasks, type CarePlanDraft,
} from '../components/clinical/CarePlanFields'
import { Screen, AppBar, Body, SectionHead, Btn, BottomBar, Mono, Notice } from '../components/q'

interface Props {
  navigation: any
  route: { params: { patientId: string; patientName?: string } }
}

/**
 * The doctor writes the patient's care plan. Reachable on its own from the
 * appointment list, and reachable as a section inside the consultation plan --
 * both render the same `CarePlanFields`, so a change to how a plan is written
 * lands in both places or neither.
 *
 * Works the same whether the doctor is seeing the patient at a hospital or
 * through a direct booking; the server resolves which from the caller, and a
 * plan written independently simply has no hospital attached.
 *
 * The patient reads it in Queue's My Care, unchanged.
 */
export function CarePlanComposeScreen({ navigation, route }: Props) {
  const { theme: t } = useTheme()
  const { patientId, patientName } = route.params

  const [draft, setDraft] = useState<CarePlanDraft>(() => emptyDraft())
  const [saving, setSaving] = useState(false)

  const problem = draftProblem(draft)
  const filled = filledTasks(draft)

  async function save() {
    if (problem) { Alert.alert('Not ready to send', problem); return }

    haptics.tap()
    setSaving(true)
    const starts = new Date()
    const endsOn = endsOnFor(starts, draft.duration)

    const res = await createCarePlan({
      patientId,
      title: draft.title.trim(),
      condition: draft.condition.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      startsOn: fmtLocalDate(starts),
      ...(endsOn ? { endsOn } : {}),
      tasks: toCreateTasks(draft),
    })
    setSaving(false)

    if (!res.ok) { haptics.error(); Alert.alert('Could not save', res.error); return }
    haptics.success()
    Alert.alert('Plan shared', `${patientName ?? 'Your patient'} can see it in My care now.`)
    navigation.goBack()
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
      <Screen>
        <AppBar title="New care plan" sub={patientName} onBack={() => navigation.goBack()} />

        <Body>
          <SectionHead title="The plan" />
          <CarePlanFields value={draft} onChange={setDraft} />

          <Notice tone="neutral" icon="time-outline">
            You say how often. The patient picks the clock times in their own app, so a reminder
            lands when they are actually awake.
          </Notice>
        </Body>

        <BottomBar meta={
          <Mono size={12} weight="600" color={t.q.ink70}>
            {filled.length} activit{filled.length === 1 ? 'y' : 'ies'} · {durationText(draft.duration)}
          </Mono>
        }>
          <Btn grow label="Start plan" loading={saving} disabled={!!problem || saving} onPress={save} />
        </BottomBar>
      </Screen>
    </KeyboardAvoidingView>
  )
}
