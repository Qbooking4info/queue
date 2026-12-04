import { useCallback, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Text, TextInput } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Btn, Empty, Sheet, Notice, MONO,
} from '@queue/shared/components/q'
import {
  listMyCaregivers, inviteAssignment, respondToAssignment, endAssignment, setAssignmentScope,
  SCOPE_COPY, type Assignment, type AssignmentScope,
} from '@queue/shared/lib/caregiver'

/**
 * The patient's side: who looks after their care, and what they are allowed to
 * do about it.
 *
 * The one thing this screen exists to make easy is taking access away. A
 * patient who has fallen out with a carer, or changed agency, needs to end it
 * in two taps without reading anything, so "End this" is on the detail sheet
 * with nothing above it but the scope.
 *
 * The scope control lives here and only here, because the database only lets
 * the client change it: a caregiver cannot grant themselves the right to write
 * into somebody's medical record.
 */

interface Props { navigation: any }

export function MyCaregiversScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const [active, setActive] = useState<Assignment[] | null>(null)
  const [pending, setPending] = useState<Assignment[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Assignment | null>(null)

  const load = useCallback(async () => {
    const res = await listMyCaregivers()
    if ('error' in res) { setActive([]); setRefreshing(false); return }
    setActive(res.active)
    setPending(res.pending)
    setRefreshing(false)
  }, [])

  useFocusEffect(useCallback(() => { load() }, [load]))

  const answer = async (a: Assignment, accept: boolean) => {
    const err = await respondToAssignment(a.id, accept)
    if (err) Alert.alert('That did not go through', err)
    else { haptics.success(); await load() }
  }

  const end = (a: Assignment) => Alert.alert(
    'End this caregiver link?',
    `${a.caregiverName ?? 'They'} will immediately stop seeing your care plan and readings.`,
    [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'End it', style: 'destructive', onPress: async () => {
          const err = await endAssignment(a.id)
          if (err) Alert.alert('Could not end it', err)
          else { haptics.success(); setEditing(null); await load() }
        },
      },
    ],
  )

  return (
    <Screen>
      <AppBar
        title="My caregivers"
        sub="Who helps manage your care"
        onBack={() => navigation.goBack()}
        right={<Btn small variant="ghost" label="Add" icon="person-add-outline" onPress={() => setAdding(true)} />}
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        {/* A caregiver asking for access. The verification state is on this
            card, not buried, because it is the one fact the patient needs in
            order to decide. */}
        {pending.filter(a => a.invited_by === 'caregiver').length > 0 && (
          <>
            <SectionHead title="Waiting for you" />
            <Card>
              {pending.filter(a => a.invited_by === 'caregiver').map((a, i) => (
                <View key={a.id}>
                  {i > 0 && <Hair />}
                  <View style={{ padding: 14, gap: 10 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: t.q.ink }}>
                      {a.caregiverName ?? 'Someone'} wants to be your caregiver
                    </Text>
                    {!!a.caregiverQualification && (
                      <Text style={{ fontSize: 12.5, color: t.q.ink70 }}>
                        They say they are: {a.caregiverQualification}
                      </Text>
                    )}
                    <Notice tone={a.caregiverVerification === 'verified' ? 'green' : 'amber'}>
                      {a.caregiverVerification === 'verified'
                        ? 'Queue has checked their qualifications.'
                        : 'Queue has NOT checked who this person is or what they are qualified to do. Only accept if you know them.'}
                    </Notice>
                    <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink60 }}>
                      If you accept, they can see your care plan, what you have kept, and your
                      readings. They cannot book, pay, or cancel anything.
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Btn grow small label="Accept" icon="checkmark" onPress={() => answer(a, true)} />
                      <Btn grow small variant="secondary" label="Decline" onPress={() => answer(a, false)} />
                    </View>
                  </View>
                </View>
              ))}
            </Card>
          </>
        )}

        {pending.filter(a => a.invited_by === 'client').length > 0 && (
          <>
            <SectionHead title="Waiting for them" />
            <Card>
              {pending.filter(a => a.invited_by === 'client').map((a, i) => (
                <View key={a.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon="hourglass-outline" iconTone="amber"
                    title={a.caregiverName ?? 'Unknown'}
                    sub="Has not answered yet"
                    right={<Btn small variant="ghost" label="Cancel" onPress={() => end(a)} />}
                  />
                </View>
              ))}
            </Card>
          </>
        )}

        <SectionHead title="Your caregivers" />

        {active == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 30 }} />
        ) : active.length === 0 ? (
          <Card>
            <Empty
              icon="people-outline"
              title="No caregivers"
              body="If someone helps you keep your care plan — a nurse, a home-care worker, a relative — you can let them follow it and, if you want, record on your behalf."
              action="Add a caregiver"
              onAction={() => setAdding(true)}
            />
          </Card>
        ) : (
          <Card>
            {active.map((a, i) => (
              <View key={a.id}>
                {i > 0 && <Hair />}
                <Row
                  icon="person-outline"
                  iconTone={a.scope === 'monitor_record' ? 'amber' : 'green'}
                  title={a.caregiverName ?? 'Unknown'}
                  sub={SCOPE_COPY[a.scope].label}
                  onPress={() => setEditing(a)}
                  chevron
                />
              </View>
            ))}
          </Card>
        )}

        <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
          <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>
            A caregiver is not the same as someone managing your account. They cannot book
            appointments, pay, or cancel — only follow your plan, and record on your behalf if you
            allow it.
          </Text>
        </View>

        <View style={{ height: 24 }} />
      </Body>

      {adding && (
        <AddCaregiverSheet onClose={() => setAdding(false)} onDone={async () => { setAdding(false); await load() }} />
      )}

      {editing && (
        <CaregiverDetailSheet
          a={editing}
          onClose={() => setEditing(null)}
          onEnd={() => end(editing)}
          onChanged={async () => { setEditing(null); await load() }}
        />
      )}
    </Screen>
  )
}

function AddCaregiverSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { theme: t } = useTheme()
  const [code, setCode] = useState('')
  const [scope, setScope] = useState<AssignmentScope>('monitor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async () => {
    setBusy(true); setError(null)
    const res = await inviteAssignment({ code, as: 'client', scope })
    setBusy(false)
    if ('error' in res) { setError(res.error); return }
    haptics.success()
    onDone()
  }

  return (
    <Sheet title="Add a caregiver" sub="Enter their Caregiver ID" onClose={onClose}>
      <View style={{ gap: 16 }}>
        <TextInput
          value={code}
          onChangeText={v => { setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)); setError(null) }}
          placeholder="ABC123"
          placeholderTextColor={t.q.ink60}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          autoFocus
          style={{
            borderWidth: 1, borderColor: t.q.line, backgroundColor: t.q.field,
            borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14,
            fontFamily: MONO, fontSize: 24, fontWeight: '700', letterSpacing: 6,
            textAlign: 'center', color: t.q.ink,
          }}
          accessibilityLabel="Their Caregiver ID"
        />

        <View style={{ gap: 8 }}>
          <CardLabel>They may</CardLabel>
          {(Object.keys(SCOPE_COPY) as AssignmentScope[]).map(s => (
            <ScopeOption key={s} scope={s} on={scope === s} onPress={() => setScope(s)} />
          ))}
        </View>

        {scope === 'monitor_record' && (
          <Notice tone="amber">
            They will be able to tick tasks off and enter readings as if from you. Each entry is
            marked as theirs, so you and your clinic can tell them apart.
          </Notice>
        )}

        {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}
        <Btn grow label="Send the request" icon="send-outline" loading={busy} disabled={code.length !== 6} onPress={send} />
      </View>
    </Sheet>
  )
}

function CaregiverDetailSheet({ a, onClose, onEnd, onChanged }: {
  a: Assignment
  onClose: () => void
  onEnd: () => void
  onChanged: () => void
}) {
  const { theme: t } = useTheme()
  const [scope, setScope] = useState<AssignmentScope>(a.scope)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (scope === a.scope) { onClose(); return }
    setBusy(true)
    const err = await setAssignmentScope(a.id, scope)
    setBusy(false)
    if (err) Alert.alert('Could not change it', err)
    else { haptics.success(); onChanged() }
  }

  return (
    <Sheet title={a.caregiverName ?? 'Caregiver'} sub={a.caregiverCode ?? undefined} onClose={onClose}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <CardLabel>They may</CardLabel>
          {(Object.keys(SCOPE_COPY) as AssignmentScope[]).map(s => (
            <ScopeOption key={s} scope={s} on={scope === s} onPress={() => setScope(s)} />
          ))}
        </View>

        {scope !== a.scope && <Btn grow label="Save this change" loading={busy} onPress={save} />}

        <Btn variant="danger" label="End this caregiver link" icon="close-circle-outline" onPress={onEnd} />

        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
          Ending it takes effect immediately. Anything they already recorded stays in your record,
          marked as entered by them.
        </Text>
      </View>
    </Sheet>
  )
}

function ScopeOption({ scope, on, onPress }: { scope: AssignmentScope; on: boolean; onPress: () => void }) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      style={{
        padding: 12, borderRadius: 12, borderWidth: 1,
        borderColor: on ? t.q.primary : t.q.line,
        backgroundColor: on ? t.q.sel : 'transparent',
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      <Text style={{ fontSize: 14, fontWeight: '700', color: on ? t.q.primary : t.q.ink }}>
        {SCOPE_COPY[scope].label}
      </Text>
      <Text style={{ fontSize: 12, lineHeight: 17, color: t.q.ink60, marginTop: 2 }}>
        {SCOPE_COPY[scope].detail}
      </Text>
    </Pressable>
  )
}
