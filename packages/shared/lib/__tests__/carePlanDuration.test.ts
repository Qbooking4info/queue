import {
  endsOnFor, durationText, draftProblem, emptyDraft, blankTask, toCreateTasks, filledTasks,
  type Duration, type CarePlanDraft,
} from '../carePlanDraft'

const d = (count: string, unit: Duration['unit']): Duration => ({ count, unit })

// Midday so a timezone offset cannot roll any of these onto the day before.
const MAR_15 = new Date(2026, 2, 15, 12)

describe('endsOnFor', () => {
  it('counts days', () => {
    expect(endsOnFor(MAR_15, d('10', 'days'))).toBe('2026-03-25')
  })

  it('counts weeks as seven days each', () => {
    expect(endsOnFor(MAR_15, d('4', 'weeks'))).toBe('2026-04-12')
  })

  it('counts months as calendar months, keeping the day of the month', () => {
    expect(endsOnFor(MAR_15, d('3', 'months'))).toBe('2026-06-15')
  })

  it('crosses a year boundary', () => {
    expect(endsOnFor(new Date(2026, 10, 20, 12), d('3', 'months'))).toBe('2027-02-20')
  })

  it('clamps a day of the month the target month does not have', () => {
    // 31 March + 1 month is 30 April, not 1 May: a plan must not quietly move
    // into the following month.
    expect(endsOnFor(new Date(2026, 2, 31, 12), d('1', 'months'))).toBe('2026-04-30')
  })

  it('handles February in a non-leap year', () => {
    expect(endsOnFor(new Date(2026, 0, 31, 12), d('1', 'months'))).toBe('2026-02-28')
  })

  it('has no end date when ongoing', () => {
    expect(endsOnFor(MAR_15, d('4', 'weeks'))).not.toBeNull()
    expect(endsOnFor(MAR_15, d('', 'ongoing'))).toBeNull()
  })

  it('refuses a count that is not a positive number', () => {
    expect(endsOnFor(MAR_15, d('', 'days'))).toBeNull()
    expect(endsOnFor(MAR_15, d('0', 'weeks'))).toBeNull()
    expect(endsOnFor(MAR_15, d('abc', 'months'))).toBeNull()
  })
})

describe('durationText', () => {
  it('reads naturally in the plural and the singular', () => {
    expect(durationText(d('30', 'days'))).toBe('30 days')
    expect(durationText(d('1', 'day' as Duration['unit']))).toBe('1 day')
    expect(durationText(d('1', 'weeks'))).toBe('1 week')
    expect(durationText(d('2', 'months'))).toBe('2 months')
  })

  it('says ongoing rather than a number', () => {
    expect(durationText(d('4', 'ongoing'))).toBe('ongoing')
  })

  it('says so when nothing usable was typed', () => {
    expect(durationText(d('', 'weeks'))).toBe('no duration set')
  })
})

describe('draftProblem', () => {
  const ready = (): CarePlanDraft => ({
    ...emptyDraft('Blood pressure control'),
    tasks: [{ ...blankTask('Check blood pressure') }],
  })

  it('passes a complete draft', () => {
    expect(draftProblem(ready())).toBeNull()
  })

  it('wants a plan name', () => {
    expect(draftProblem({ ...ready(), title: '  ' })).toMatch(/name/i)
  })

  it('wants at least one activity', () => {
    expect(draftProblem({ ...ready(), tasks: [blankTask()] })).toMatch(/activity/i)
  })

  it('wants a date on a one-off activity, naming which one', () => {
    const draft = { ...ready(), tasks: [{ ...blankTask('Repeat the blood test'), cadence: 'once' as const }] }
    const problem = draftProblem(draft)
    expect(problem).toContain('Repeat the blood test')
  })

  it('accepts a one-off activity that has a date', () => {
    const draft = {
      ...ready(),
      tasks: [{ ...blankTask('Repeat the blood test'), cadence: 'once' as const, dueOn: '2026-04-01' }],
    }
    expect(draftProblem(draft)).toBeNull()
  })

  it('wants a usable duration unless the plan is ongoing', () => {
    expect(draftProblem({ ...ready(), duration: d('', 'weeks') })).toMatch(/how long/i)
    expect(draftProblem({ ...ready(), duration: d('0', 'days') })).toMatch(/how long/i)
    expect(draftProblem({ ...ready(), duration: d('', 'ongoing') })).toBeNull()
  })
})

describe('filledTasks and toCreateTasks', () => {
  it('ignores the blank rows the form leaves behind', () => {
    const draft = { ...emptyDraft('P'), tasks: [blankTask('Walk for 30 minutes'), blankTask(), blankTask('   ')] }
    expect(filledTasks(draft)).toHaveLength(1)
    expect(toCreateTasks(draft)).toHaveLength(1)
  })

  it('sends dueOn for a one-off and the repeat fields otherwise', () => {
    const draft = {
      ...emptyDraft('P'),
      tasks: [
        { ...blankTask('Daily walk'), timesPerPeriod: 2 },
        { ...blankTask('Blood test'), cadence: 'once' as const, dueOn: '2026-04-01' },
      ],
    }
    const [repeating, once] = toCreateTasks(draft)
    expect(repeating).toEqual({ title: 'Daily walk', cadence: 'daily', timesPerPeriod: 2, durationWeeks: null })
    expect(once).toEqual({ title: 'Blood test', cadence: 'once', dueOn: '2026-04-01' })
  })

  it('trims the titles it sends', () => {
    const draft = { ...emptyDraft('P'), tasks: [blankTask('  Walk for 30 minutes  ')] }
    expect(toCreateTasks(draft)[0].title).toBe('Walk for 30 minutes')
  })

  /**
   * `measure` is deliberately not sent: care_plan_tasks.measure exists only in
   * the unapplied 20261122000001, and /api/care-plans whitelists task fields,
   * so a measure would be dropped server-side without a word. This asserts the
   * omission so nobody "fixes" it into a silent no-op later.
   */
  it('does not send a measure', () => {
    const draft = { ...emptyDraft('P'), tasks: [blankTask('Check blood pressure')] }
    expect(Object.keys(toCreateTasks(draft)[0]).sort())
      .toEqual(['cadence', 'durationWeeks', 'timesPerPeriod', 'title'])
  })
})
