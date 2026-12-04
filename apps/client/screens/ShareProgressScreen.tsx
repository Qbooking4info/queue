import { useCallback, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { Text, TextInput } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Btn, Empty, Sheet, Notice,
  MONO, NUMS,
} from '@queue/shared/components/q'
import {
  listShares, lookupRecipient, inviteShare, respondToShare, revokeShare,
  changeShareScope, renewShare, shareStanding, daysLeft,
  SCOPE_COPY, RELATION_COPY,
  type CareShare, type ShareScope, type ShareRelation,
} from '@queue/shared/lib/careSharing'

/**
 * Who can see how the patient is doing.
 *
 * The screen is built around one idea: a patient should be able to answer "who
 * is looking at my health record" in under five seconds, and stop any of them
 * in one tap. So the live shares come first, in plain language -- a name, what
 * they can see, when it ends -- and the invitation flow is below them rather
 * than above.
 *
 * The other half of the screen is the shares pointed at the patient: somebody
 * else's progress they have been asked to follow. Both halves live here because
 * a patient in a support group is on both sides of the same arrangement, and
 * two screens for it would mean two places to check.
 */

interface Props { navigation: any }

export function ShareProgressScreen({ navigation }: Props) {
  const { theme: t } = useTheme()
  const { user } = useAuth() as any

  const [outgoing, setOutgoing] = useState<CareShare[] | null>(null)
  const [incoming, setIncoming] = useState<CareShare[]>([])
  const [myCode, setMyCode] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<CareShare | null>(null)

  const load = useCallback(async () => {
    const res = await listShares()
    if ('error' in res) {
      setOutgoing([])
      setRefreshing(false)
      return
    }
    setOutgoing(res.outgoing)
    setIncoming(res.incoming)
    setMyCode(user?.patient_code ?? null)
    setRefreshing(false)
  }, [user?.patient_code])

  useFocusEffect(useCallback(() => { load() }, [load]))

  const stop = (s: CareShare) => Alert.alert(
    s.incoming ? 'Stop following?' : 'Stop sharing?',
    s.incoming
      ? `You will no longer see ${s.otherName ?? 'their'} progress.`
      : `${s.otherName ?? 'They'} will no longer see your progress. You can share again later.`,
    [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Stop', style: 'destructive', onPress: async () => {
          const err = await revokeShare(s.id)
          if (err) Alert.alert('Could not stop it', err)
          else { haptics.success(); await load() }
        },
      },
    ],
  )

  const answer = async (s: CareShare, accept: boolean) => {
    const err = await respondToShare(s.id, accept)
    if (err) Alert.alert('That did not go through', err)
    else { haptics.success(); await load() }
  }

  return (
    <Screen>
      <AppBar title="Sharing" sub="Who can see your progress" onBack={() => navigation.goBack()} />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        {/* Invitations aimed at this patient go first and nowhere else: a
            pending request buried under a list is one that is never answered. */}
        {incoming.some(s => s.status === 'pending') && (
          <>
            <SectionHead title="Waiting for you" />
            <Card>
              {incoming.filter(s => s.status === 'pending').map((s, i) => (
                <View key={s.id}>
                  {i > 0 && <Hair />}
                  <View style={{ padding: 14, gap: 10 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: t.q.ink }}>
                      {s.otherName ?? 'A patient'} wants to share their progress with you
                    </Text>
                    <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.ink60 }}>
                      You would see: {SCOPE_COPY[s.scope].detail}
                    </Text>
                    {!!s.note && (
                      <Text style={{ fontSize: 12.5, fontStyle: 'italic', color: t.q.ink70 }}>“{s.note}”</Text>
                    )}
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Btn grow small label="Accept" icon="checkmark" onPress={() => answer(s, true)} />
                      <Btn grow small variant="secondary" label="Decline" onPress={() => answer(s, false)} />
                    </View>
                  </View>
                </View>
              ))}
            </Card>
          </>
        )}

        {/* ── outgoing ──────────────────────────────────────────────────────── */}
        <SectionHead title="People who can see your progress" />

        {outgoing == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 30 }} />
        ) : outgoing.filter(s => s.status === 'pending' || s.status === 'active').length === 0 ? (
          <Card>
            <Empty
              icon="people-outline"
              title="You are not sharing with anyone"
              body="You can let your doctor, a caregiver, a relative or another patient see how consistently you keep your plan. You choose how much they see, and you can stop it at any time."
              action="Share with someone"
              onAction={() => setInviting(true)}
            />
          </Card>
        ) : (
          <Card>
            {outgoing
              .filter(s => s.status === 'pending' || s.status === 'active')
              .map((s, i) => (
                <View key={s.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon={s.status === 'pending' ? 'hourglass-outline' : 'eye-outline'}
                    iconTone={s.status === 'pending' ? 'amber' : 'green'}
                    title={s.otherName ?? 'Unknown'}
                    sub={`${SCOPE_COPY[s.scope].label}  ·  ${shareStanding(s)}`}
                    onPress={() => setEditing(s)}
                    chevron
                  />
                  {/* The expiry warning sits on the row rather than inside the
                      detail sheet: renewal is the one action nobody goes
                      looking for, so it has to come to them. */}
                  {s.status === 'active' && daysLeft(s) <= 7 && daysLeft(s) > 0 && (
                    <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                      <Notice tone="amber">
                        This ends in {daysLeft(s)} day{daysLeft(s) === 1 ? '' : 's'}. Extend it if
                        they still need to see your progress.
                      </Notice>
                    </View>
                  )}
                </View>
              ))}
          </Card>
        )}

        {!!outgoing?.length && (
          <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
            <Btn label="Share with someone else" icon="person-add-outline" variant="secondary"
              onPress={() => setInviting(true)} />
          </View>
        )}

        {/* ── incoming, accepted ────────────────────────────────────────────── */}
        {incoming.some(s => s.status === 'active') && (
          <>
            <SectionHead title="Progress shared with you" />
            <Card>
              {incoming.filter(s => s.status === 'active').map((s, i) => (
                <View key={s.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon="person-outline"
                    title={s.otherName ?? 'A patient'}
                    sub={`${SCOPE_COPY[s.scope].label}  ·  ${shareStanding(s)}`}
                    onPress={() => navigation.navigate('SharedProgress', {
                      patientId: s.patient_id, name: s.otherName, scope: s.scope,
                    })}
                    chevron
                  />
                </View>
              ))}
            </Card>
          </>
        )}

        {/* ── the patient's own ID, so somebody can share with them ─────────── */}
        {!!myCode && (
          <>
            <SectionHead title="Your Patient ID" />
            <Card pad>
              <CardLabel>Give this to someone who wants to share with you</CardLabel>
              <Text style={[{ fontFamily: MONO, fontSize: 26, fontWeight: '700', letterSpacing: 4, color: t.q.ink, marginTop: 8 }, NUMS]}>
                {myCode}
              </Text>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60, marginTop: 8 }}>
                This ID identifies your account. Someone who has it can ask to share their progress
                with you, or invite you to see theirs — but it gives nobody access on its own, and
                every request still needs your answer.
              </Text>
            </Card>
          </>
        )}

        {/* ── the ended ones, kept visible ──────────────────────────────────── */}
        {!!outgoing?.some(s => ['revoked', 'expired', 'declined'].includes(s.status)) && (
          <>
            <SectionHead title="Ended" />
            <Card>
              {outgoing
                .filter(s => ['revoked', 'expired', 'declined'].includes(s.status))
                .slice(0, 10)
                .map((s, i) => (
                  <View key={s.id}>
                    {i > 0 && <Hair />}
                    <Row dim icon="eye-off-outline" title={s.otherName ?? 'Unknown'}
                      sub={shareStanding(s)} />
                  </View>
                ))}
            </Card>
            <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
                Kept so you can see who used to have access. They cannot see anything now.
              </Text>
            </View>
          </>
        )}

        <View style={{ height: 24 }} />
      </Body>

      {inviting && (
        <InviteSheet onClose={() => setInviting(false)} onDone={async () => { setInviting(false); await load() }} />
      )}

      {editing && (
        <ShareDetailSheet
          share={editing}
          onClose={() => setEditing(null)}
          onStop={() => { const s = editing; setEditing(null); stop(s) }}
          onChanged={async () => { setEditing(null); await load() }}
        />
      )}
    </Screen>
  )
}

/**
 * Inviting somebody, in two steps: find them, then choose what they see.
 *
 * Two steps on purpose. A single form with an ID field and a scope picker lets
 * somebody grant full access to a mistyped code without ever seeing a name, and
 * a six-character code is one slip from a stranger.
 */
function InviteSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { theme: t } = useTheme()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<{ id: string; name: string; code: string } | null>(null)
  const [scope, setScope] = useState<ShareScope>('adherence')
  const [relation, setRelation] = useState<ShareRelation>('doctor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const find = async () => {
    setBusy(true); setError(null)
    const res = await lookupRecipient(code)
    setBusy(false)
    if ('error' in res) { setError(res.error); return }
    setFound(res)
  }

  const send = async () => {
    setBusy(true); setError(null)
    const res = await inviteShare({ code, scope, relation })
    setBusy(false)
    if ('error' in res) { setError(res.error); return }
    haptics.success()
    onDone()
  }

  return (
    <Sheet
      title={found ? 'What can they see?' : 'Share with someone'}
      sub={found ? found.name : 'Enter their Patient ID'}
      onClose={onClose}
    >
      {!found ? (
        <View style={{ gap: 14 }}>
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
            accessibilityLabel="Their Patient ID"
          />
          <Text style={{ fontSize: 12, lineHeight: 18, color: t.q.ink60 }}>
            Their Patient ID is six characters, shown on their own Sharing screen. You will see
            whose account it is before anything is shared.
          </Text>
          {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}
          <Btn grow label="Find this person" loading={busy} disabled={code.length !== 6} onPress={find} />
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <View style={{ backgroundColor: t.q.sel, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: t.q.ink }}>{found.name}</Text>
            <Text style={[{ fontFamily: MONO, fontSize: 12, color: t.q.primary, marginTop: 2 }, NUMS]}>
              {found.code}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <CardLabel>They are</CardLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(Object.keys(RELATION_COPY) as ShareRelation[]).map(r => (
                <Choice key={r} label={RELATION_COPY[r]} on={relation === r} onPress={() => setRelation(r)} />
              ))}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <CardLabel>They can see</CardLabel>
            {(Object.keys(SCOPE_COPY) as ShareScope[]).map(s => (
              <ScopeOption key={s} scope={s} on={scope === s} onPress={() => setScope(s)} />
            ))}
          </View>

          {/* The widest scope carries the consequence nobody thinks about:
              a task title names the drug, which names the condition. */}
          {scope === 'full' && (
            <Notice tone="amber">
              Task names can reveal what you are being treated for. Only choose this for someone who
              should know your diagnosis.
            </Notice>
          )}

          {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}

          <Btn grow label="Send the request" icon="send-outline" loading={busy} onPress={send} />
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            They have to accept before they can see anything. It ends automatically after 90 days
            unless you extend it, and you can stop it at any time.
          </Text>
        </View>
      )}
    </Sheet>
  )
}

function ShareDetailSheet({ share, onClose, onStop, onChanged }: {
  share: CareShare
  onClose: () => void
  onStop: () => void
  onChanged: () => void
}) {
  const { theme: t } = useTheme()
  const [scope, setScope] = useState<ShareScope>(share.scope)
  const [busy, setBusy] = useState(false)

  const saveScope = async () => {
    if (scope === share.scope) { onClose(); return }
    setBusy(true)
    const err = await changeShareScope(share.id, scope)
    setBusy(false)
    if (err) Alert.alert('Could not change it', err)
    else { haptics.success(); onChanged() }
  }

  const extend = async () => {
    setBusy(true)
    const err = await renewShare(share.id, 90)
    setBusy(false)
    if (err) Alert.alert('Could not extend it', err)
    else { haptics.success(); onChanged() }
  }

  return (
    <Sheet title={share.otherName ?? 'Share'} sub={shareStanding(share)} onClose={onClose}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <CardLabel>They can see</CardLabel>
          {(Object.keys(SCOPE_COPY) as ShareScope[]).map(s => (
            <ScopeOption key={s} scope={s} on={scope === s} onPress={() => setScope(s)} />
          ))}
        </View>

        {scope !== share.scope && (
          <Btn grow label="Save this change" loading={busy} onPress={saveScope} />
        )}

        <Btn variant="secondary" label="Extend by 90 days" icon="time-outline" loading={busy} onPress={extend} />
        <Btn variant="danger" label="Stop sharing" icon="close-circle-outline" onPress={onStop} />

        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
          Stopping takes effect immediately. Anything they already saw, they already know — stopping
          a share cannot undo that.
        </Text>
      </View>
    </Sheet>
  )
}

function ScopeOption({ scope, on, onPress }: { scope: ShareScope; on: boolean; onPress: () => void }) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12,
        borderWidth: 1,
        borderColor: on ? t.q.primary : t.q.line,
        backgroundColor: on ? t.q.sel : 'transparent',
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      <Ionicons
        name={on ? 'radio-button-on' : 'radio-button-off'}
        size={18}
        color={on ? t.q.primary : t.q.ink60}
        style={{ marginTop: 1 }}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: on ? t.q.primary : t.q.ink }}>
          {SCOPE_COPY[scope].label}
        </Text>
        <Text style={{ fontSize: 12, lineHeight: 17, color: t.q.ink60, marginTop: 2 }}>
          {SCOPE_COPY[scope].detail}
        </Text>
      </View>
    </Pressable>
  )
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { theme: t } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
        backgroundColor: on ? t.q.sel : 'transparent',
        borderWidth: 1, borderColor: on ? 'transparent' : t.q.line,
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      <Text style={{ fontSize: 12.5, fontWeight: '700', color: on ? t.q.primary : t.q.ink60 }}>{label}</Text>
    </Pressable>
  )
}
