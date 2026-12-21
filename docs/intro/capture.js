// Walks each app and screenshots the key screens. Every tap goes through real
// CDP input events -- the apps' Pressables answer synthetic DOM events only
// sometimes, which silently produced four screenshots of the sign-in page.
// The visible text of every shot is logged so each image can be verified.
//
//   QUEUE_E2E_PASSWORD=... node docs/intro/capture.js [app]
const { Cdp, phone, go, evaluate, clickAt, fillInput, shot, visibleText, sleep } = require('./cdp.js')

// Read from the environment, never hardcoded: this file is committed, and a
// password in a tracked file is in the history for good even after it is
// deleted. The accounts themselves are in scripts/e2e/accounts.json, which is
// why that file is not committed either.
const PASS = process.env.QUEUE_E2E_PASSWORD
if (!PASS) {
  console.error('Set QUEUE_E2E_PASSWORD (the shared e2e account password) and run again.')
  process.exit(2)
}
const APPS = {
  patient:   { port: 8081, email: 'e2e.patient@queuetest.com',  tabs: ['Home', 'Appointments', 'My Records', 'Messages'] },
  doctor:    { port: 8082, email: 'e2e.doctor@queuetest.com',   tabs: ['Home', 'Queue', 'Inbox', 'Schedule', 'Messages'] },
  hospital:  { port: 8083, email: 'e2e.hospital@queuetest.com', tabs: ['Home', 'Queue', 'Walk-in', 'Appointments', 'More'] },
  ambulance: { port: 8084, email: 'e2e.crew@queuetest.com',     tabs: ['Run', 'Messages', 'Crew'] },
}

/** bottomOnly restricts the match to the tab bar; tab labels also appear in body copy. */
async function tap(c, label, bottomOnly) {
  const r = await evaluate(c, `(() => {
    const want = ${JSON.stringify(label)}.trim().toLowerCase(), h = window.innerHeight;
    const hit = [...document.querySelectorAll('div,span,a,button')].filter(e => {
      if ((e.innerText || '').trim().toLowerCase() !== want) return false;
      const q = e.getBoundingClientRect();
      if (!(q.width > 0 && q.height > 0)) return false;
      return ${bottomOnly ? 'true' : 'false'} ? q.top > h * 0.78 : true;
    }).sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height)[0];
    if (!hit) return null;
    const q = hit.getBoundingClientRect();
    return { x: q.x + q.width / 2, y: q.y + q.height / 2 };
  })()`)
  if (!r) return false
  await clickAt(c, r.x, r.y)
  return true
}

async function login(c, app, cfg) {
  await go(c, `http://localhost:${cfg.port}`, 30000)
  await sleep(8000)
  await shot(c, `./shots/${app}-00-landing.png`)
  if (!await evaluate(c, `document.body.innerText.includes('Password')`)) {
    await tap(c, 'Sign in'); await sleep(7000)
    await shot(c, `./shots/${app}-01-signin.png`)
    await fillInput(c, 0, cfg.email); await fillInput(c, 1, PASS)
    await tap(c, 'Sign in'); await sleep(18000)
  }
  const txt = await visibleText(c, 300)
  if (/invalid login|credentials/i.test(txt)) throw new Error(`${app}: login rejected`)
  if (/Password/.test(txt)) throw new Error(`${app}: still on the sign-in form`)
  return txt
}

;(async () => {
  const only = process.argv[2]
  const c = await Cdp.connect(); await phone(c)
  for (const [app, cfg] of Object.entries(APPS)) {
    if (only && only !== app) continue
    console.log(`\n########## ${app} ##########`)
    try {
      await login(c, app, cfg)
      for (const tab of cfg.tabs) {
        const ok = await tap(c, tab, true)
        await sleep(8000)
        const slug = tab.toLowerCase().replace(/\s+/g, '')
        await shot(c, `./shots/${app}-tab-${slug}.png`)
        console.log(`\n--- ${app} / ${tab} (hit=${ok}) ---\n${await visibleText(c, 450)}`)
      }
    } catch (e) {
      console.log(`${app} FAILED: ${e.message}`)
    }
  }
  process.exit(0)
})().catch(e => { console.error('FAIL', e.message); process.exit(1) })
