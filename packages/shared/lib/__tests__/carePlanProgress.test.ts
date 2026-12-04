/**
 * The care-plan counting rules, pinned.
 *
 * These were a closure inside CarePlansScreen until the home screen's priority
 * tile needed the same answer. The reason they are tested now rather than then
 * is that two surfaces reading one rule is exactly the arrangement that drifts:
 * the appointment system had three separate hand-rolled definitions of
 * "awaiting approval", which is how a booking could be counted on a dashboard
 * and missing from the list that dashboard linked to.
 *
 * The properties worth holding, in order of how much a patient would be misled
 * by breaking them:
 *  - a task's ticks are counted inside its OWN period, so last week's walk does
 *    not satisfy this week's;
 *  - a finished course stops asking, and is absent from both halves of the
 *    ratio rather than dragging it down;
 *  - a one-off that is not due yet does not ask either.
 */
import {
  periods, periodStart, slotsOf, isLive, dueTasks, slotLog,
  todayProgress, planProgress, logsSince,
  type PlanTask, type PlanLog,
} from '../carePlanProgress'

// A Wednesday, so "this week" and "this month" are both strictly before today
// and a bug that confuses them with today is visible.
const NOW = new Date(2026, 10, 25, 9, 30) // 25 Nov 2026
const P = periods(NOW)

const task = (over: Partial<PlanTask> & { id: string }): PlanTask => ({
  title: over.id, cadence: 'daily', due_on: null, times_per_period: 1, ends_on: null, ...over,
})
const log = (task_id: string, done_on: string, slot = 0): PlanLog => ({ task_id, done_on, slot })

describe('periods', () => {
  it('starts the week on Monday and the month on the 1st', () => {
    expect(P).toEqual({ today: '2026-11-25', week: '2026-11-23', month: '2026-11-01' })
  })

  it('keeps a Sunday inside the week that began on the Monday before it', () => {
    // The off-by-one that matters: with a Sunday-based week, a Sunday tick
    // would open a fresh week and a weekly task would ask twice in two days.
    expect(periods(new Date(2026, 10, 29)).week).toBe('2026-11-23')
  })

  it('reaches back far enough to evaluate every rule', () => {
    expect(logsSince(P)).toBe(P.month)
    // In the first days of a month the week start is the earlier of the two.
    expect(logsSince(periods(new Date(2026, 11, 2)))).toBe('2026-11-30')
  })
})

describe('periodStart', () => {
  it('measures each cadence against its own period', () => {
    expect(periodStart(task({ id: 'd', cadence: 'daily' }), P)).toBe(P.today)
    expect(periodStart(task({ id: 'w', cadence: 'weekly' }), P)).toBe(P.week)
    expect(periodStart(task({ id: 'm', cadence: 'monthly' }), P)).toBe(P.month)
  })
})

describe('slotsOf', () => {
  it('gives one occurrence per dose', () => {
    expect(slotsOf(task({ id: 't', times_per_period: 3 }))).toBe(3)
  })

  it('never returns zero, so a task cannot become un-tickable', () => {
    expect(slotsOf(task({ id: 't', times_per_period: 0 }))).toBe(1)
    expect(slotsOf(task({ id: 't', times_per_period: undefined as never }))).toBe(1)
  })

  it('counts a one-off as a single occurrence whatever its times_per_period says', () => {
    expect(slotsOf(task({ id: 't', cadence: 'once', times_per_period: 4 }))).toBe(1)
  })
})

describe('isLive / dueTasks', () => {
  it('stops asking once a course has run out', () => {
    expect(isLive(task({ id: 't', ends_on: '2026-11-24' }), P.today)).toBe(false)
    expect(isLive(task({ id: 't', ends_on: '2026-11-25' }), P.today)).toBe(true)
    expect(isLive(task({ id: 't', ends_on: null }), P.today)).toBe(true)
  })

  it('asks for a one-off only once it is due, and keeps asking when overdue', () => {
    const tasks = [
      task({ id: 'future', cadence: 'once', due_on: '2026-12-01' }),
      task({ id: 'today', cadence: 'once', due_on: '2026-11-25' }),
      task({ id: 'overdue', cadence: 'once', due_on: '2026-11-20' }),
    ]
    expect(dueTasks(tasks, P.today).map(t => t.id)).toEqual(['today', 'overdue'])
  })

  it('hands back the caller’s own row type', () => {
    // Not a type-only concern: CarePlansScreen sorts by sort_order after this
    // call, and a narrowed row would have dropped the column at runtime too if
    // the function had rebuilt the objects instead of filtering them.
    const rows = [{ ...task({ id: 'a' }), sort_order: 7 }]
    expect(dueTasks(rows, P.today)[0].sort_order).toBe(7)
  })
})

describe('slotLog', () => {
  const weekly = task({ id: 'walk', cadence: 'weekly', times_per_period: 2 })

  it('counts a tick made earlier in the same week', () => {
    expect(slotLog([log('walk', '2026-11-23')], weekly, 0, P)).toBeDefined()
  })

  it('does NOT count last week’s tick towards this week', () => {
    // The property most likely to be broken by a refactor, and the one a
    // patient would notice: a plan that reports itself kept when it is not.
    expect(slotLog([log('walk', '2026-11-22')], weekly, 0, P)).toBeUndefined()
  })

  it('keeps each dose separate, so one tick cannot satisfy two', () => {
    const logs = [log('walk', '2026-11-23', 0)]
    expect(slotLog(logs, weekly, 0, P)).toBeDefined()
    expect(slotLog(logs, weekly, 1, P)).toBeUndefined()
  })

  it('ignores the date and the slot for a one-off, which is done once and for all', () => {
    const once = task({ id: 'scan', cadence: 'once', due_on: '2026-11-01' })
    expect(slotLog([log('scan', '2026-11-02', 3)], once, 0, P)).toBeDefined()
  })

  it('returns the caller’s own log row, including the id a delete needs', () => {
    const rows = [{ ...log('walk', '2026-11-23'), id: 'log-1' }]
    expect(slotLog(rows, weekly, 0, P)?.id).toBe('log-1')
  })
})

describe('todayProgress', () => {
  it('counts every dose of every asking task', () => {
    const tasks = [
      task({ id: 'bp', cadence: 'daily', times_per_period: 2 }),
      task({ id: 'walk', cadence: 'weekly', times_per_period: 1 }),
    ]
    const logs = [log('bp', P.today, 0), log('walk', P.week, 0)]
    expect(todayProgress(tasks, logs, P)).toEqual({ due: 3, done: 2 })
  })

  it('leaves a finished course out of BOTH figures', () => {
    // Counting it as outstanding would leave the tile permanently at 1 of 2 for
    // a course the patient finished correctly.
    const tasks = [
      task({ id: 'bp' }),
      task({ id: 'antibiotic', ends_on: '2026-11-20' }),
    ]
    expect(todayProgress(tasks, [log('bp', P.today)], P)).toEqual({ due: 1, done: 1 })
  })

  it('reports nothing due when every task is a one-off still in the future', () => {
    const tasks = [task({ id: 'scan', cadence: 'once', due_on: '2026-12-25' })]
    expect(todayProgress(tasks, [], P)).toEqual({ due: 0, done: 0 })
  })

  it('cannot exceed what was asked for, even with duplicate logs', () => {
    const tasks = [task({ id: 'bp', times_per_period: 1 })]
    const logs = [log('bp', P.today, 0), log('bp', P.today, 0)]
    const { due, done } = todayProgress(tasks, logs, P)
    expect(done).toBeLessThanOrEqual(due)
  })
})

describe('planProgress', () => {
  const STARTED = '2026-01-01'

  it('is null when the plan asks for nothing, rather than a confident 0%', () => {
    expect(planProgress([], [], P, STARTED)).toBeNull()
    expect(planProgress([task({ id: 'done', ends_on: '2026-01-02' })], [], P, STARTED)).toBeNull()
  })

  it('reads 100% only when every period is satisfied', () => {
    const tasks = [
      task({ id: 'bp', cadence: 'daily', times_per_period: 2 }),
      task({ id: 'walk', cadence: 'weekly', times_per_period: 1 }),
    ]
    const logs = [log('bp', P.today, 0), log('bp', P.today, 1), log('walk', P.week, 0)]
    expect(planProgress(tasks, logs, P, STARTED)).toBe(100)
  })

  it('rounds to the nearest whole percent', () => {
    const tasks = [task({ id: 'bp', times_per_period: 3 })]
    expect(planProgress(tasks, [log('bp', P.today, 0)], P, STARTED)).toBe(33)
  })

  it('never counts ticks from before the plan itself began', () => {
    // A plan written on Tuesday must not arrive already part-kept because the
    // patient happened to log something against the task on Monday.
    const tasks = [task({ id: 'walk', cadence: 'weekly', times_per_period: 1 })]
    const logs = [log('walk', '2026-11-23')]
    expect(planProgress(tasks, logs, P, '2026-11-24')).toBe(0)
    expect(planProgress(tasks, logs, P, '2026-11-23')).toBe(100)
  })
})
