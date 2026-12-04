/**
 * The day-by-day adherence rules.
 *
 * These tests exist because the obvious implementation of this chart is wrong
 * in three specific ways, and each of them produces a graph that looks
 * plausible while misrepresenting the patient:
 *
 *  - spreading a weekly task over seven days, which makes a perfectly kept
 *    plan render as seven partial days;
 *  - treating a day that asked for nothing as a 0% day, which turns a plan with
 *    one weekly task into a wall of failures;
 *  - averaging day percentages when bucketing, which weights a one-task day as
 *    heavily as a six-task day.
 *
 * Each has a test below. The fixtures use fixed dates so a run at 23:59 on a
 * Sunday cannot produce a different answer from one at 00:01 on the Monday.
 */
import {
  dailySeries, bucketSeries, unscheduledTasks, adherenceTone, adherenceSummary,
  type TaskTime,
} from '../carePlanAdherence'
import type { PlanTask, PlanLog } from '../carePlanProgress'

// Wednesday 2026-11-25. Chosen mid-week so a weekly task can be scheduled both
// before and after "today" within the same window.
const TODAY = new Date(2026, 10, 25, 12, 0, 0)

const daily = (id: string, per = 1, endsOn: string | null = null): PlanTask => ({
  id, title: id, cadence: 'daily', due_on: null, times_per_period: per, ends_on: endsOn,
})
const weekly = (id: string, per = 1): PlanTask => ({
  id, title: id, cadence: 'weekly', due_on: null, times_per_period: per, ends_on: null,
})
const monthly = (id: string): PlanTask => ({
  id, title: id, cadence: 'monthly', due_on: null, times_per_period: 1, ends_on: null,
})
const once = (id: string, dueOn: string): PlanTask => ({
  id, title: id, cadence: 'once', due_on: dueOn, times_per_period: 1, ends_on: null,
})

const time = (taskId: string, over: Partial<TaskTime> = {}): TaskTime => ({
  task_id: taskId, slot: 0, enabled: true, day_of_week: null, day_of_month: null, ...over,
})

const log = (taskId: string, doneOn: string, slot = 0): PlanLog => ({ task_id: taskId, done_on: doneOn, slot })

describe('dailySeries — a daily task', () => {
  it('asks for its full count every day it is live', () => {
    const s = dailySeries([daily('a', 3)], [], [], '2026-01-01', 7, TODAY)
    expect(s.days).toHaveLength(7)
    expect(s.days.every(d => d.expected === 3)).toBe(true)
    expect(s.expected).toBe(21)
  })

  it('counts a partly-kept day at its real fraction, not as kept or missed', () => {
    const s = dailySeries([daily('a', 3)], [], [log('a', '2026-11-25', 0), log('a', '2026-11-25', 1)], '2026-01-01', 1, TODAY)
    expect(s.days[0]).toMatchObject({ expected: 3, done: 2, pct: 67 })
    // Not a perfect day, so it neither counts towards nor continues a streak.
    expect(s.perfectDays).toBe(0)
    expect(s.streak).toBe(0)
  })

  it('stops asking after the task ends, keeping the history before it', () => {
    // Ends two days before today, so the last two days of a 5-day window ask
    // nothing while the earlier ones still do.
    const s = dailySeries([daily('a', 1, '2026-11-23')], [], [log('a', '2026-11-22')], '2026-01-01', 5, TODAY)
    const byDate = Object.fromEntries(s.days.map(d => [d.date, d.expected]))
    expect(byDate['2026-11-23']).toBe(1)
    expect(byDate['2026-11-24']).toBe(0)
    expect(byDate['2026-11-25']).toBe(0)
    expect(s.done).toBe(1)
  })

  it('asks nothing for a day before the plan began', () => {
    const s = dailySeries([daily('a')], [], [], '2026-11-24', 4, TODAY)
    const byDate = Object.fromEntries(s.days.map(d => [d.date, d.expected]))
    expect(byDate['2026-11-22']).toBe(0)
    expect(byDate['2026-11-23']).toBe(0)
    expect(byDate['2026-11-24']).toBe(1)
    expect(byDate['2026-11-25']).toBe(1)
  })

  it('never lets duplicate ticks push a day over its own ceiling', () => {
    // Two rows for the same slot should not read as two kept occurrences.
    const logs = [log('a', '2026-11-25', 0), log('a', '2026-11-25', 0)]
    const s = dailySeries([daily('a', 1)], [], logs, '2026-01-01', 1, TODAY)
    expect(s.days[0]).toMatchObject({ expected: 1, done: 1, pct: 100 })
  })
})

describe('dailySeries — a weekly task falls on its own day only', () => {
  it('asks only on the chosen weekday, not spread across the week', () => {
    // Monday = 1. The window covers Thu 19th to Wed 25th, which contains one
    // Monday: the 23rd.
    const s = dailySeries([weekly('w')], [time('w', { day_of_week: 1 })], [], '2026-01-01', 7, TODAY)
    const asking = s.days.filter(d => d.expected > 0)
    expect(asking).toHaveLength(1)
    expect(asking[0].date).toBe('2026-11-23')
    expect(asking[0].expected).toBe(1)
  })

  it('asks twice in a week when two weekdays are chosen', () => {
    const times = [time('w', { slot: 0, day_of_week: 1 }), time('w', { slot: 1, day_of_week: 4 })]
    const s = dailySeries([weekly('w', 2)], times, [], '2026-01-01', 7, TODAY)
    // Monday the 23rd and Thursday the 19th both fall in the window.
    expect(s.days.filter(d => d.expected > 0).map(d => d.date)).toEqual(['2026-11-19', '2026-11-23'])
    expect(s.expected).toBe(2)
  })

  it('ignores a silenced occurrence', () => {
    const s = dailySeries([weekly('w')], [time('w', { day_of_week: 1, enabled: false })], [], '2026-01-01', 7, TODAY)
    expect(s.expected).toBe(0)
    expect(s.activeDays).toBe(0)
  })
})

describe('dailySeries — a task with no day chosen is left out and declared', () => {
  it('excludes it from the series rather than guessing a day', () => {
    const s = dailySeries([weekly('w')], [], [], '2026-01-01', 7, TODAY)
    expect(s.expected).toBe(0)
    expect(s.unscheduled).toBe(1)
  })

  it('counts a monthly task with no day of month as unscheduled too', () => {
    expect(unscheduledTasks([monthly('m')], [])).toHaveLength(1)
    expect(unscheduledTasks([monthly('m')], [time('m', { day_of_month: 25 })])).toHaveLength(0)
  })

  it('never calls a daily task unscheduled — every day is its day', () => {
    expect(unscheduledTasks([daily('a')], [])).toHaveLength(0)
  })
})

describe('dailySeries — a one-off', () => {
  it('asks once, on its due date', () => {
    const s = dailySeries([once('o', '2026-11-24')], [], [], '2026-01-01', 7, TODAY)
    const asking = s.days.filter(d => d.expected > 0)
    expect(asking).toHaveLength(1)
    expect(asking[0].date).toBe('2026-11-24')
  })
})

describe('dailySeries — streaks', () => {
  const sevenDaily = [daily('a')]

  it('counts consecutive complete days up to the most recent asking day', () => {
    const logs = ['2026-11-23', '2026-11-24', '2026-11-25'].map(d => log('a', d))
    const s = dailySeries(sevenDaily, [], logs, '2026-01-01', 7, TODAY)
    expect(s.streak).toBe(3)
  })

  it('breaks on a missed day', () => {
    const logs = ['2026-11-23', '2026-11-25'].map(d => log('a', d))
    const s = dailySeries(sevenDaily, [], logs, '2026-01-01', 7, TODAY)
    expect(s.streak).toBe(1)
  })

  it('is not extended or broken by a day that asked for nothing', () => {
    // A weekly task on Mondays, kept on the 23rd. The six other days ask
    // nothing, and must neither break the streak nor each count as a kept day.
    const s = dailySeries([weekly('w')], [time('w', { day_of_week: 1 })], [log('w', '2026-11-23')], '2026-01-01', 7, TODAY)
    expect(s.streak).toBe(1)
    expect(s.activeDays).toBe(1)
    expect(s.pct).toBe(100)
  })

  it('reports the best run in the window, not just the current one', () => {
    // Kept 19th, 20th, 21st; missed 22nd; kept 23rd.
    const logs = ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-23'].map(d => log('a', d))
    const s = dailySeries(sevenDaily, [], logs, '2026-01-01', 7, TODAY)
    expect(s.bestStreak).toBe(3)
    expect(s.streak).toBe(0)   // today (the 25th) asked and was missed
  })
})

describe('dailySeries — the window percentage', () => {
  it('is null when nothing was asked for, rather than a confident zero', () => {
    const s = dailySeries([], [], [], '2026-01-01', 7, TODAY)
    expect(s.pct).toBeNull()
    expect(adherenceSummary(s)).toBe('Nothing was scheduled in this period.')
  })

  it('is occurrences kept over occurrences asked, across the whole window', () => {
    const logs = [log('a', '2026-11-25', 0), log('a', '2026-11-24', 0)]
    const s = dailySeries([daily('a')], [], logs, '2026-01-01', 4, TODAY)
    expect(s).toMatchObject({ expected: 4, done: 2, pct: 50 })
  })
})

describe('bucketSeries', () => {
  it('leaves a short series alone', () => {
    const s = dailySeries([daily('a')], [], [], '2026-01-01', 7, TODAY)
    expect(bucketSeries(s.days, 30)).toHaveLength(7)
  })

  it('averages by occurrences, not by day percentage', () => {
    // Two days in one bucket: one asked 1 and got 1, the other asked 5 and got
    // 0. By occurrences that is 1/6 = 17%. Averaging the day percentages would
    // give 50%, which would report a badly missed day as half-kept.
    const days = [
      { date: '2026-11-24', expected: 1, done: 1, pct: 100 },
      { date: '2026-11-25', expected: 5, done: 0, pct: 0 },
    ]
    const [bucket] = bucketSeries(days, 1)
    expect(bucket).toMatchObject({ expected: 6, done: 1, pct: 17 })
  })

  it('reports a bucket that asked for nothing as null, not zero', () => {
    const days = [
      { date: '2026-11-24', expected: 0, done: 0, pct: null },
      { date: '2026-11-25', expected: 0, done: 0, pct: null },
    ]
    expect(bucketSeries(days, 1)[0].pct).toBeNull()
  })
})

describe('adherenceTone', () => {
  it('has a distinct answer for "nothing to say"', () => {
    expect(adherenceTone(null)).toBe('none')
  })

  it('bands at 80 and 50', () => {
    expect(adherenceTone(100)).toBe('good')
    expect(adherenceTone(80)).toBe('good')
    expect(adherenceTone(79)).toBe('partial')
    expect(adherenceTone(50)).toBe('partial')
    expect(adherenceTone(49)).toBe('poor')
    expect(adherenceTone(0)).toBe('poor')
  })
})
