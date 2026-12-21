import { sessionOverrunMinutes } from '../sessionPace'

/** 12:04 on an arbitrary day, matching the handoff's own mock clock. */
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(2026, 10, 30, h, m, 0, 0)
  return d
}

describe('sessionOverrunMinutes', () => {
  it('projects the handoff figure: 6 waiting at 13 min, closing 14:00, now 12:04', () => {
    // 12:04 + 6*13 = 13:22 -- comfortably inside the session, so nothing to say.
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: 13 * 60, waiting: 6, now: at('12:04') })).toBeNull()
    // The same queue an hour and a half later IS the handoff's +25.
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: 13 * 60, waiting: 6, now: at('13:07') })).toBe(25)
  })

  it('says nothing rather than zero when there is nothing to project', () => {
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: null, waiting: 6, now: at('13:07') })).toBeNull()
    expect(sessionOverrunMinutes({ closesAt: null, avgConsultSecs: 780, waiting: 6, now: at('13:07') })).toBeNull()
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: 780, waiting: 0, now: at('13:07') })).toBeNull()
  })

  it('swallows an overrun inside the noise of a median consult', () => {
    // 13:55 + 1*13 min = 14:08, eight minutes over. Not worth a figure.
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: 780, waiting: 1, now: at('13:55') })).toBeNull()
  })

  it('measures from now, not from the close, once the session has overrun', () => {
    // 14:30, three people left at 13 min each -> 15:09, i.e. 69 minutes past
    // the 14:00 close. Measuring from the close would have said 39.
    expect(sessionOverrunMinutes({ closesAt: '14:00', avgConsultSecs: 780, waiting: 3, now: at('14:30') })).toBe(69)
  })

  it('tolerates a malformed closing time', () => {
    expect(sessionOverrunMinutes({ closesAt: 'closed', avgConsultSecs: 780, waiting: 3, now: at('13:00') })).toBeNull()
  })
})
