import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { PUBLIC_CORS_HEADERS } from '@/lib/public-hospital-select'

/**
 * GET /api/public/areas          every state that has at least one hospital
 * GET /api/public/areas?state=Lagos   the cities (and LGAs, once there are any)
 *                                     within that state
 *
 * Why this exists rather than a hard-coded list of Nigeria's 36 states and 774
 * LGAs: a filter offering somewhere with nothing in it is worse than no filter.
 * A patient who picks "Zamfara" and gets an empty list learns nothing about
 * whether Queue covers Zamfara or whether the app is broken. Everything here is
 * derived from the hospitals actually registered, so every option returns at
 * least one result, and the counts let the UI say how many.
 *
 * `city` and `state` are free text on `hospitals`, filled in by whoever
 * registered each one, so the same place arrives spelled several ways ("Lagos",
 * "lagos", " Lagos "). Grouping is done on a trimmed, lower-cased key and the
 * label shown is the commonest spelling, not the first one seen.
 *
 * LGA is included in the shape but will be empty until `hospitals.lga` exists
 * and is populated -- see supabase/migrations/20261202000001. It is returned as
 * an empty array rather than omitted so the client can render the row only when
 * there is something in it, and needs no change when the column arrives.
 */
export async function OPTIONS() {
  return NextResponse.json({}, { headers: PUBLIC_CORS_HEADERS })
}

interface Row {
  city: string | null
  state: string | null
  lga?: string | null
}

/** Group free-text place names case-insensitively, keeping the commonest spelling. */
function tally(values: (string | null | undefined)[]): { name: string; count: number }[] {
  const groups = new Map<string, Map<string, number>>()
  for (const raw of values) {
    const value = raw?.trim()
    if (!value) continue
    const key = value.toLowerCase()
    const spellings = groups.get(key) ?? new Map<string, number>()
    spellings.set(value, (spellings.get(value) ?? 0) + 1)
    groups.set(key, spellings)
  }

  return [...groups.values()]
    .map(spellings => {
      let best = ''
      let bestCount = 0
      let total = 0
      for (const [spelling, n] of spellings) {
        total += n
        if (n > bestCount) { best = spelling; bestCount = n }
      }
      return { name: best, count: total }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export async function GET(req: NextRequest) {
  const db = createAdminClient()
  const wantedState = new URL(req.url).searchParams.get('state')?.trim().toLowerCase() || null

  // `lga` may not exist yet. Asking for a missing column fails the whole
  // select, so it is attempted and the query falls back without it -- which
  // keeps this route working either side of the migration.
  let rows: Row[] = []
  let hasLga = false

  const withLga = await db.from('hospitals').select('city, state, lga').limit(2000)
  if (!withLga.error) {
    rows = (withLga.data ?? []) as unknown as Row[]
    hasLga = true
  } else {
    const plain = await db.from('hospitals').select('city, state').limit(2000)
    if (plain.error) {
      return NextResponse.json({ error: plain.error.message }, { status: 500, headers: PUBLIC_CORS_HEADERS })
    }
    rows = (plain.data ?? []) as unknown as Row[]
  }

  if (!wantedState) {
    return NextResponse.json(
      { states: tally(rows.map(r => r.state)), hasLga },
      { headers: PUBLIC_CORS_HEADERS },
    )
  }

  const inState = rows.filter(r => r.state?.trim().toLowerCase() === wantedState)
  return NextResponse.json(
    {
      state: wantedState,
      cities: tally(inState.map(r => r.city)),
      lgas: hasLga ? tally(inState.map(r => r.lga)) : [],
      hasLga,
    },
    { headers: PUBLIC_CORS_HEADERS },
  )
}
