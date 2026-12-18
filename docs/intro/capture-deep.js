// Screenshots the feature screens the introduction document needs -- the ones
// behind a tab, which capture.js does not reach.
//
// Each step is: land on the app root (the session persists in localStorage, so
// this is a re-render rather than a sign-in), optionally switch tab, then click
// a row by the text it shows, wait, and shoot. The visible text of every shot
// is logged so an image can be checked against the screen it claims to be --
// a screenshot of the wrong screen is worse in a document than no screenshot.
//
//   node docs/intro/capture-deep.js [app]
//
// Needs: the four Expo dev servers up (8081-8084) and Edge running with
// --remote-debugging-port=9222.
const { Cdp, phone, go, evaluate, clickAt, shot, visibleText, sleep } = require('./cdp.js')

const APPS = {
  patient: {
    port: 8081,
    steps: [
      { file: 'p-queuepass',  tab: null, clicks: ['Queue pass'] },
      { file: 'p-booking',    tab: null, clicks: ['View booking'] },
      { file: 'p-progress',   tab: null, clicks: ['See progress'] },
      { file: 'p-sos',        tab: null, clicks: ['SOS'] },
      { file: 'p-appointments', tab: 'Appointments', clicks: [] },
      { file: 'p-records',    tab: 'My Records', clicks: [] },
      { file: 'p-messages',   tab: 'Messages', clicks: [] },
    ],
  },
  doctor: {
    port: 8082,
    steps: [
      { file: 'd-queue',     tab: 'Queue', clicks: [] },
      { file: 'd-inbox',     tab: 'Inbox', clicks: [] },
      { file: 'd-schedule',  tab: 'Schedule', clicks: [] },
      { file: 'd-locum',     tab: null, clicks: ['Locum board'] },
      { file: 'd-analytics', tab: null, clicks: ['Analytics'] },
      { file: 'd-hospitals', tab: null, clicks: ['Hospitals & Doctor ID'] },
      { file: 'd-bookin',    tab: null, clicks: ['Book a patient in'] },
    ],
  },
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

;(async () => {
  const only = process.argv[2]
  const c = await Cdp.connect(); await phone(c)
  for (const [app, cfg] of Object.entries(APPS)) {
    if (only && only !== app) continue
    console.log(`\n########## ${app} ##########`)
    for (const step of cfg.steps) {
      try {
        await go(c, `http://localhost:${cfg.port}`, 14000)
        let ok = true
        if (step.tab) { ok = await tap(c, step.tab, true); await sleep(7000) }
        for (const label of step.clicks) { ok = (await tap(c, label, false)) && ok; await sleep(6000) }
        await shot(c, `./shots/${step.file}.png`)
        console.log(`\n--- ${step.file} (hit=${ok}) ---\n${(await visibleText(c, 260))}`)
      } catch (e) {
        console.log(`${step.file} FAILED: ${e.message}`)
      }
    }
  }
  process.exit(0)
})().catch(e => { console.error('FAIL', e.message); process.exit(1) })
