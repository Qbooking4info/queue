import { useCallback, useEffect } from 'react'
import { useAuth } from '@queue/shared/contexts/AuthContext'
import { useTheme } from '@queue/shared/contexts/ThemeContext'
import { getMyUnits } from '@queue/shared/lib/crew-api'
import { navigateWhenReady } from '@queue/shared/lib/navigation'
import { DutyBanner } from '@queue/shared/components/q'

/**
 * Colours the crew app by whether this crew member is on duty, and puts the
 * banner above every screen while they are not.
 *
 * Going on duty is deliberately NOT done from here. For a crew it is more than
 * a stored flag: the unit also has to start reporting its position, and a unit
 * that is on duty without doing so is invisible to dispatch while believing
 * itself available -- the one failure this app most needs to avoid. That whole
 * path, including the permission warnings it raises, lives on the run screen, so
 * the button goes there rather than keeping a second copy of it.
 *
 * There is no break state here. `ambulances.status` has no value for one and
 * dispatch has no notion of it, so a crew shown an amber "on break" screen would
 * still be offered jobs. Colouring that state before it exists would be a lie
 * told in the one app where being wrong gets someone hurt.
 */
export function DutyBar() {
  const { crewProfile, staffProfile } = useAuth()
  const { duty, setDuty } = useTheme()
  const isCrew = !!crewProfile || staffProfile?.role === 'ambulance_crew'

  const sync = useCallback(async () => {
    if (!isCrew) { setDuty('on_duty'); return }   // an operator admin is not on a shift
    try {
      const units = await getMyUnits()
      setDuty(units.some(u => u.on_duty) ? 'on_duty' : 'off_duty')
    } catch {
      // Leave the palette alone rather than reporting a duty state we could not
      // read: a wrongly grey app reads as "you are off duty", which is worse
      // than no colour at all.
    }
  }, [isCrew, setDuty])

  useEffect(() => { sync() }, [sync])

  return (
    <DutyBanner
      label={duty === 'off_duty' ? 'this unit is not being offered jobs' : undefined}
      onEnd={isCrew ? () => navigateWhenReady('CrewTabs', { screen: 'CrewHome' }) : undefined}
    />
  )
}
