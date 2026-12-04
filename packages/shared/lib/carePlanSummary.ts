/**
 * The one care plan the home screen puts in front of the patient, reduced to
 * what fits on a tile.
 *
 * Which plan: the one with something still outstanding today, preferring a
 * clinical plan over a goal the patient set themselves -- a hospital's
 * hypertension plan outranks "walk 20 minutes" when only one can be shown. If
 * nothing is outstanding, the same choice is made anyway and the tile says so,
 * because "nothing due today" is a result the patient wants, not an empty
 * state.
 *
 * Counting is NOT done here: it is done by lib/carePlanProgress, which the Care
 * plans screen uses too, so the tile and the screen cannot disagree.
 */
import { supabase } from './supabase'
import {
  periods, logsSince, todayProgress, planProgress, dueTasks, slotsOf, slotLog,
  type PlanTask, type PlanLog,
} from './carePlanProgress'

export interface CarePlanSummary {
  planId: string
  title: string
  /** "Hypertension · Dr Okonkwo · Lagoon Hospital", or null for a self-set goal. */
  from: string | null
  /** Set by the patient themselves rather than by a hospital. */
  own: boolean
  /** Occurrences asked for today, and occurrences kept. */
  due: number
  done: number
  /** The whole plan as a percentage, or null when it asks for nothing. */
  percent: number | null
  /** The next task still outstanding today, for the one line the tile has room for. */
  nextTask: string | null
  /** How many active plans the patient has, so the tile can say "1 of 2". */
  planCount: number
  nextCheckIn: string | null
}

/**
 * Reads the patient's active plans and returns the one to show, or null when
 * there are none. RLS scopes `care_plans` to the signed-in patient (and to
 * whoever a caretaker is managing), so no patient id is passed -- the same
 * query the Care plans screen makes.
 *
 * Returns null on any failure rather than throwing: this feeds one tile on a
 * screen full of other things, and a care-plan outage must not take the
 * patient's appointment down with it.
 */
export async function getCarePlanSummary(): Promise<CarePlanSummary | null> {
  const p = periods()
  try {
    const { data, error } = await supabase.from('care_plans')
      .select('id, title, source, condition, starts_on, next_check_in, hospital:hospitals(name), doctor:doctors(full_name), tasks:care_plan_tasks(id, title, cadence, due_on, times_per_period, ends_on)')
      .eq('status', 'active')
      .lte('starts_on', p.today)
      .or(`ends_on.is.null,ends_on.gte.${p.today}`)
      .order('created_at', { ascending: false })
    if (error || !data?.length) return null

    const plans = data as unknown as {
      id: string; title: string; source: 'clinical' | 'self'; condition: string | null
      starts_on: string; next_check_in: string | null
      hospital: { name: string } | null; doctor: { full_name: string | null } | null
      tasks: PlanTask[] | null
    }[]

    const { data: logRows } = await supabase.from('care_plan_task_logs')
      .select('task_id, done_on, slot')
      .in('plan_id', plans.map(x => x.id))
      .gte('done_on', logsSince(p))
    const logs = (logRows ?? []) as PlanLog[]

    // Clinical before self-set, then whichever still has something outstanding.
    // Only after both of those does recency decide, which the query already
    // ordered by.
    const scored = plans.map(plan => {
      const tasks = plan.tasks ?? []
      const t = todayProgress(tasks, logs, p)
      return { plan, tasks, ...t, outstanding: t.due - t.done }
    })
    const pick = scored.slice().sort((a, b) =>
      (a.plan.source === b.plan.source ? 0 : a.plan.source === 'clinical' ? -1 : 1)
      || (b.outstanding > 0 ? 1 : 0) - (a.outstanding > 0 ? 1 : 0),
    )[0]
    if (!pick) return null

    const { plan, tasks, due, done } = pick
    const next = dueTasks(tasks, p.today).find(task => {
      for (let slot = 0; slot < slotsOf(task); slot++) if (!slotLog(logs, task, slot, p)) return true
      return false
    })

    return {
      planId: plan.id,
      title: plan.title,
      from: [plan.condition, plan.doctor?.full_name, plan.hospital?.name].filter(Boolean).join(' · ') || null,
      own: plan.source === 'self',
      due,
      done,
      percent: planProgress(tasks, logs, p, plan.starts_on),
      nextTask: next?.title ?? null,
      planCount: plans.length,
      nextCheckIn: plan.next_check_in,
    }
  } catch {
    return null
  }
}
