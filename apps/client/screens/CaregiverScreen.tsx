import { useCallback, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, Pressable } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Text, TextInput } from '@queue/shared/components/ui/Typography'
import { Alert } from '@queue/shared/contexts/AlertContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { haptics } from '@queue/shared/lib/haptics'
import {
  Screen, AppBar, Body, Card, CardLabel, Hair, SectionHead, Row, Btn, Empty, Sheet, Notice,
  MONO, NUMS,
} from '@queue/shared/components/q'
import { AdherenceChart } from '@queue/shared/components/care'
import {
  amICaregiver, getMyCaregiverProfile, registerAsCaregiver, listClients,
  inviteAssignment, respondToAssignment, endAssignment,
  getClientOverview, rankClients,
  type Assignment, type CaregiverProfile, type ClientOverview,
} from '@queue/shared/lib/caregiver'
import { adherenceTone } from '@queue/shared/lib/carePlanAdherence'

/**
 * Caregiver mode: one person's roster of clients.
 *
 * The screen's whole job is answering "who needs me right now". So the list is
 * ordered by who has outstanding doses today, not alphabetically, and each row
 * leads with that count. A roster sorted by name is one a caregiver has to read
 * all of, every time.
 *
 * Becoming a caregiver happens here too, because there is nowhere else for it
 * to live: the account is an ordinary patient account until a caregivers row
 * exists. The registration is honest about what it is -- an ID to give clients,
 * and no verification by anybody.
 */

interface Props { navigation: any }

export function CaregiverScreen({ navigation }: Props) {
  const { theme: t } = useTheme()

  const [isCaregiver, setIsCaregiver] = useState<boolean | null>(null)
  const [profile, setProfile] = useState<CaregiverProfile | null>(null)
  const [active, setActive] = useState<Assignment[]>([])
  const [pending, setPending] = useState<Assignment[]>([])
  const [overviews, setOverviews] = useState<ClientOverview[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [registering, setRegistering] = useState(false)

  const load = useCallback(async () => {
    const yes = await amICaregiver()
    setIsCaregiver(yes)
    if (!yes) { setOverviews([]); setRefreshing(false); return }

    setProfile(await getMyCaregiverProfile())

    const res = await listClients()
    if ('error' in res) { setOverviews([]); setRefreshing(false); return }
    setActive(res.active)
    setPending(res.pending)

    // Each client's picture, fetched together. Sequential would mean eight
    // round trips before the first row could be drawn, on a connection that may
    // well be 3G in somebody's front room.
    const rows = await Promise.all(res.active.map(a => getClientOverview(a, 14)))
    setOverviews(rankClients(rows))
    setRefreshing(false)
  }, [])

  useFocusEffect(useCallback(() => { load() }, [load]))

  const answer = async (a: Assignment, accept: boolean) => {
    const err = await respondToAssignment(a.id, accept)
    if (err) Alert.alert('That did not go through', err)
    else { haptics.success(); await load() }
  }

  const end = (a: Assignment) => Alert.alert(
    'End this link?',
    `You will no longer see ${a.clientName ?? 'this client'}'s care plan or readings.`,
    [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'End it', style: 'destructive', onPress: async () => {
          const err = await endAssignment(a.id)
          if (err) Alert.alert('Could not end it', err)
          else { haptics.success(); await load() }
        },
      },
    ],
  )

  // ── not a caregiver yet ────────────────────────────────────────────────────

  if (isCaregiver === false) {
    return (
      <Screen>
        <AppBar title="Caregiver" onBack={() => navigation.goBack()} />
        <Body>
          <Card>
            <Empty
              icon="people-circle-outline"
              title="Caregiver mode"
              body="If you look after other people's care — as a nurse, a home-care worker, or for a relative who cannot manage their own — you can follow their care plans and readings here, once they agree to it."
              action="Set this up"
              onAction={() => setRegistering(true)}
            />
          </Card>
          <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
            <Text style={{ fontSize: 12.5, lineHeight: 19, color: t.q.ink60 }}>
              Being a caregiver gives you no access on its own. Each client invites you, or accepts
              your request, and decides whether you may only watch or may also record on their
              behalf. They can end it at any time.
            </Text>
            <Text style={{ fontSize: 12.5, lineHeight: 19, color: t.q.ink60 }}>
              This is separate from managing a dependent&apos;s account, which lets you book and pay
              for them. Caregiver access does neither.
            </Text>
          </View>
        </Body>

        {registering && (
          <RegisterSheet onClose={() => setRegistering(false)} onDone={async () => { setRegistering(false); await load() }} />
        )}
      </Screen>
    )
  }

  // ── the roster ────────────────────────────────────────────────────────────

  const needing = overviews?.filter(o => o.outstanding > 0).length ?? 0

  return (
    <Screen>
      <AppBar
        title="My clients"
        sub={isCaregiver && overviews
          ? needing
            ? `${needing} need${needing === 1 ? 's' : ''} attention today`
            : `${overviews.length} client${overviews.length === 1 ? '' : 's'} · all up to date`
          : undefined}
        onBack={() => navigation.goBack()}
        right={<Btn small variant="ghost" label="Add" icon="person-add-outline" onPress={() => setInviting(true)} />}
      />

      <Body refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }}
          tintColor={t.q.primary} colors={[t.q.primary]} />
      }>
        {/* Invitations waiting on the caregiver, above the roster. */}
        {pending.filter(a => a.invited_by === 'client').length > 0 && (
          <>
            <SectionHead title="Waiting for you" />
            <Card>
              {pending.filter(a => a.invited_by === 'client').map((a, i) => (
                <View key={a.id}>
                  {i > 0 && <Hair />}
                  <View style={{ padding: 14, gap: 10 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: t.q.ink }}>
                      {a.clientName ?? 'A patient'} has asked you to be their caregiver
                    </Text>
                    <Text style={{ fontSize: 12.5, color: t.q.ink60 }}>
                      {a.scope === 'monitor_record'
                        ? 'You would be able to see and record on their behalf.'
                        : 'You would be able to see their plan and readings, but not record.'}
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

        {/* Requests the caregiver made and nobody has answered. Shown so they
            are not invited twice. */}
        {pending.filter(a => a.invited_by === 'caregiver').length > 0 && (
          <>
            <SectionHead title="Waiting for them" />
            <Card>
              {pending.filter(a => a.invited_by === 'caregiver').map((a, i) => (
                <View key={a.id}>
                  {i > 0 && <Hair />}
                  <Row
                    icon="hourglass-outline" iconTone="amber"
                    title={a.clientName ?? 'Unknown'}
                    sub="Has not answered yet"
                    right={<Btn small variant="ghost" label="Cancel" onPress={() => end(a)} />}
                  />
                </View>
              ))}
            </Card>
          </>
        )}

        <SectionHead title="Clients" />

        {overviews == null ? (
          <ActivityIndicator color={t.q.primary} style={{ marginTop: 30 }} />
        ) : overviews.length === 0 ? (
          <Card>
            <Empty
              icon="people-outline"
              title="No clients yet"
              body="Give a client your Caregiver ID, or add them with their Patient ID. Either way they have to agree before you can see anything."
              action="Add a client"
              onAction={() => setInviting(true)}
            />
          </Card>
        ) : overviews.map(o => (
          <ClientCard
            key={o.clientId}
            o={o}
            onPress={() => navigation.navigate('CaregiverClient', {
              clientId: o.clientId,
              name: o.name,
              scope: o.scope,
              assignmentId: active.find(a => a.client_id === o.clientId)?.id,
            })}
          />
        ))}

        {/* The ID a client types. Kept at the bottom: it is referred to once per
            client and would be clutter at the top of a daily screen. */}
        {!!profile && (
          <>
            <SectionHead title="Your Caregiver ID" />
            <Card pad>
              <CardLabel>Give this to a client who wants to add you</CardLabel>
              <Text style={[{ fontFamily: MONO, fontSize: 26, fontWeight: '700', letterSpacing: 4, color: t.q.ink, marginTop: 8 }, NUMS]}>
                {profile.caregiver_code}
              </Text>
              {profile.verification !== 'verified' && (
                <View style={{ marginTop: 12 }}>
                  {/* Said plainly. Nothing in Queue has checked this person's
                      licence, and a screen that stayed silent about it would
                      imply otherwise to the client reading it. */}
                  <Notice tone="amber">
                    Queue has not checked your qualifications. Clients are told this when they add
                    you, so they can decide for themselves.
                  </Notice>
                </View>
              )}
            </Card>
          </>
        )}

        <View style={{ height: 24 }} />
      </Body>

      {inviting && (
        <AddClientSheet onClose={() => setInviting(false)} onDone={async () => { setInviting(false); await load() }} />
      )}
    </Screen>
  )
}

/**
 * One client's row: the figure that decides whether to tap it, then the
 * fourteen-day shape so a steady decline is visible from the roster rather than
 * only from inside.
 */
function ClientCard({ o, onPress }: { o: ClientOverview; onPress: () => void }) {
  const { theme: t } = useTheme()
  const tone = adherenceTone(o.series?.pct ?? null)
  const toneColor = tone === 'good' ? t.q.green : tone === 'partial' ? t.q.amber : tone === 'poor' ? t.q.red : t.q.ink60

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${o.name ?? 'Client'}, ${o.outstanding} outstanding today`}>
      {({ pressed }) => (
        <Card style={pressed ? { opacity: 0.85 } : undefined}>
          <View style={{ padding: 14, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: t.q.ink }}>
                  {o.name ?? 'Client'}
                </Text>
                <Text style={{ fontSize: 12.5, color: t.q.ink60, marginTop: 2 }}>
                  {[
                    o.outstanding
                      ? `${o.outstanding} outstanding now`
                      : o.plans.length ? 'Nothing outstanding' : 'No active plan',
                    o.scope === 'monitor' ? 'watch only' : null,
                  ].filter(Boolean).join('  ·  ')}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[{ fontSize: 20, fontWeight: '800', color: toneColor }, NUMS]}>
                  {o.series?.pct == null ? '—' : `${o.series.pct}%`}
                </Text>
                <Text style={{ fontSize: 10, color: t.q.ink60 }}>14 days</Text>
              </View>
            </View>

            {o.series && <AdherenceChart series={o.series} height={34} maxBars={14} hideFooter />}

            {o.nextAppointment && (
              <Text style={{ fontSize: 11.5, color: t.q.ink60 }}>
                Next appointment {fmtShort(o.nextAppointment.date)}
                {o.nextAppointment.startTime ? ` at ${o.nextAppointment.startTime}` : ''}
                {o.nextAppointment.hospitalName ? ` · ${o.nextAppointment.hospitalName}` : ''}
              </Text>
            )}
          </View>
        </Card>
      )}
    </Pressable>
  )
}

function RegisterSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { theme: t } = useTheme()
  const [kind, setKind] = useState<'professional' | 'family'>('professional')
  const [qual, setQual] = useState('')
  const [busy, setBusy] = useState(false)

  const go = async () => {
    setBusy(true)
    const res = await registerAsCaregiver({ kind, qualification: qual.trim() || undefined })
    setBusy(false)
    if ('error' in res) { Alert.alert('Could not set this up', res.error); return }
    haptics.success()
    onDone()
  }

  return (
    <Sheet title="Set up caregiver mode" sub="You will get an ID to give your clients" onClose={onClose}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <CardLabel>You look after people</CardLabel>
          {([
            ['professional', 'As my work', 'A nurse, home-care worker or similar, with clients.'],
            ['family', 'For my family', 'A relative or two whose care you help manage.'],
          ] as const).map(([k, label, detail]) => (
            <Pressable
              key={k}
              onPress={() => setKind(k)}
              style={{
                padding: 12, borderRadius: 12, borderWidth: 1,
                borderColor: kind === k ? t.q.primary : t.q.line,
                backgroundColor: kind === k ? t.q.sel : 'transparent',
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: kind === k }}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: kind === k ? t.q.primary : t.q.ink }}>{label}</Text>
              <Text style={{ fontSize: 12, color: t.q.ink60, marginTop: 2 }}>{detail}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ gap: 6 }}>
          <CardLabel>Your qualification (optional)</CardLabel>
          <TextInput
            value={qual}
            onChangeText={setQual}
            placeholder="e.g. Registered Nurse, RN 12345"
            placeholderTextColor={t.q.ink60}
            maxLength={160}
            style={{
              borderWidth: 1, borderColor: t.q.line, backgroundColor: t.q.field,
              borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11,
              fontSize: 14.5, color: t.q.ink,
            }}
          />
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
            Shown to clients as something you stated about yourself. Queue does not check it, and
            tells them so.
          </Text>
        </View>

        <Btn grow label="Create my Caregiver ID" loading={busy} onPress={go} />
      </View>
    </Sheet>
  )
}

function AddClientSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { theme: t } = useTheme()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async () => {
    setBusy(true); setError(null)
    const res = await inviteAssignment({ code, as: 'caregiver' })
    setBusy(false)
    if ('error' in res) { setError(res.error); return }
    haptics.success()
    onDone()
  }

  return (
    <Sheet title="Add a client" sub="Enter their Patient ID" onClose={onClose}>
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
          accessibilityLabel="Client's Patient ID"
        />
        {error && <Text style={{ fontSize: 12.5, color: t.q.red }}>{error}</Text>}
        <Btn grow label="Send the request" icon="send-outline" loading={busy} disabled={code.length !== 6} onPress={send} />
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.q.ink60 }}>
          They decide whether to accept, and whether you may record on their behalf. Until they do,
          you see nothing. A request you make starts as watch-only.
        </Text>
      </View>
    </Sheet>
  )
}

const fmtShort = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
