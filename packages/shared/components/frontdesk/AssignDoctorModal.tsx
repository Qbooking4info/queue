import { useState } from 'react'
import { Modal, View, Pressable, StyleSheet, ActivityIndicator, ScrollView } from 'react-native'
import { Text } from '@queue/shared/components/ui/Typography'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '../../contexts/ThemeContext'
import { haptics } from '../../lib/haptics'
import { assignAppointmentDoctor } from '../../lib/api'
import type { AdminDoctorRow } from '../../lib/admin-api'

interface Props {
  appointmentId: string
  patientName: string
  /** Every doctor at this hospital (or clinic), on duty or not. */
  doctors: AdminDoctorRow[]
  onClose: () => void
  onAssigned: () => void
}

/**
 * Hand a checked-in walk-in to a doctor.
 *
 * The one thing this screen must not do is hide the doctors it cannot use. The
 * server refuses anyone who is on a break or off duty, and a front desk that
 * sees a short list has no idea whether Dr Salami is missing because she is on
 * a break or because nobody ever linked her. So every doctor is listed, the
 * unavailable ones are disabled with the reason on the row, and the count at
 * the top says how many of them can actually take a patient right now.
 *
 * The duty rule is the server's, not ours (see the `assign_doctor` case in
 * web/src/app/api/appointments/[id]/route.ts). It is mirrored here only to
 * disable the row up front rather than let someone tap and be refused; if the
 * two ever disagree the server still wins, and its message is shown verbatim.
 */
export function AssignDoctorModal({ appointmentId, patientName, doctors, onClose, onAssigned }: Props) {
  const { theme: t } = useTheme()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  const available = doctors.filter(d => d.availability_status === 'on_duty')

  async function assign(d: AdminDoctorRow) {
    setBusy(d.id)
    setError('')
    const { error: err } = await assignAppointmentDoctor(appointmentId, d.id)
    setBusy(null)
    if (err) { haptics.error(); setError(err); return }
    haptics.success()
    onAssigned()
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.overlay}>
        <View style={[st.card, { backgroundColor: t.q.elev, borderColor: t.q.line }]}>
          <Text accessibilityRole="header" style={[st.title, { color: t.q.ink }]}>Assign a doctor</Text>
          <Text style={[st.sub, { color: t.q.ink60 }]}>
            {patientName}
            {' · '}
            {available.length === 0
              ? 'nobody is on duty'
              : `${available.length} of ${doctors.length} on duty`}
          </Text>

          {doctors.length === 0 ? (
            <Text style={{ fontSize: 13, lineHeight: 19, color: t.q.ink70, marginTop: 14 }}>
              No doctors are linked to this hospital yet. Add them under More, then Staff &amp; doctors.
            </Text>
          ) : (
            <ScrollView style={{ marginTop: 14, maxHeight: 330 }}>
              {doctors.map(d => {
                const off = d.availability_status !== 'on_duty'
                const why = d.availability_status === 'on_break' ? 'On a break' : 'Off duty'
                return (
                  <Pressable
                    key={d.id}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: off || busy !== null }}
                    accessibilityLabel={`${d.title ? d.title + ' ' : ''}${d.full_name}${off ? `, ${why}, cannot be assigned` : ''}`}
                    disabled={off || busy !== null}
                    onPress={() => assign(d)}
                    style={({ pressed }) => [st.row, {
                      borderColor: t.q.line,
                      backgroundColor: pressed ? t.q.selSolid : 'transparent',
                      opacity: off ? 0.55 : 1,
                    }]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '600', color: t.q.ink }}>
                        {d.title ? `${d.title} ` : ''}{d.full_name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 12.5, color: off ? t.q.amber : t.q.ink60, marginTop: 2 }}>
                        {[d.specialty_name, off ? why : null].filter(Boolean).join(' · ') || 'On duty'}
                      </Text>
                    </View>
                    {busy === d.id
                      ? <ActivityIndicator size="small" color={t.q.primary} />
                      : !off && <Ionicons name="arrow-forward" size={15} color={t.q.ink60} />}
                  </Pressable>
                )
              })}
            </ScrollView>
          )}

          {/* The server's message, as it sent it. */}
          {!!error && (
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.q.red, marginTop: 10 }}>{error}</Text>
          )}

          <Pressable onPress={onClose} disabled={busy !== null} accessibilityRole="button"
            style={[st.close, { borderColor: t.q.line }]}>
            <Text style={{ color: t.q.ink70, fontWeight: '600', fontSize: 14 }}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 380, borderRadius: 18, borderWidth: 1, padding: 20 },
  title: { fontSize: 17, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 11, marginBottom: 8, minHeight: 56 },
  close: { borderRadius: 12, borderWidth: 1, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
})
