// Removes the TEST demo data seeded on 2026-12-12 for the Queue introduction
// document (docs/Queue-Introduction.pdf). Deletes only rows whose ids are listed
// in demo-seed-ids.json, so it cannot touch anything else.
//
//   node scripts/e2e/cleanup-demo-seed.js          # show what would be deleted
//   node scripts/e2e/cleanup-demo-seed.js --apply  # actually delete
//
// It does NOT remove the four e2e.* role accounts, which predate this seed and
// which scripts/e2e/provision.js manages.
process.loadEnvFile(require('path').join(__dirname, '../../web/.env.local'))
const { createClient } = require('../../web/node_modules/@supabase/supabase-js')
const fs = require('fs')
const path = require('path')

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } })

const APPLY = process.argv.includes('--apply')
const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo-seed-ids.json'), 'utf8'))

// Children first: care_plan_tasks cascade from care_plans, but delete explicitly
// so a partial run is still correct.
const ORDER = [
  ['care_plan_tasks', ids.care_plan_tasks],
  ['care_plans', ids.care_plans],
  ['appointments', ids.appointments],
  ['users', ids.users],
]

;(async () => {
  console.log(APPLY ? 'DELETING seeded demo rows\n' : 'DRY RUN — pass --apply to delete\n')
  for (const [table, list] of ORDER) {
    if (!list || !list.length) { console.log(`${table.padEnd(18)} nothing recorded`); continue }
    if (!APPLY) { console.log(`${table.padEnd(18)} would delete ${list.length}`); continue }
    const { error, count } = await sb.from(table).delete({ count: 'exact' }).in('id', list)
    console.log(`${table.padEnd(18)} ${error ? 'ERROR ' + error.message : `deleted ${count}`}`)
  }
  if (APPLY) console.log('\nDone. The four e2e.* accounts were left in place.')
})().catch(e => { console.error('FAILED', e.message); process.exit(1) })
