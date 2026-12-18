// Minimal Chrome DevTools Protocol driver. No npm deps: Node 24 has global
// WebSocket and fetch. Drives Edge headless to screenshot the Expo web builds.
const fs = require('fs')

const DBG = 'http://127.0.0.1:9222'

async function pageTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`${DBG}/json/list`)).json()
      const p = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl)
      if (p) return p.webSocketDebuggerUrl
    } catch { /* browser not up yet */ }
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('no page target; is Edge running with --remote-debugging-port=9222?')
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map() }

  static async connect() {
    const url = await pageTarget()
    const ws = new WebSocket(url)
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
    const c = new Cdp(ws)
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data)
      if (m.id && c.pending.has(m.id)) {
        const { res, rej } = c.pending.get(m.id); c.pending.delete(m.id)
        m.error ? rej(new Error(m.error.message)) : res(m.result)
      } else if (m.method) {
        const h = c.handlers.get(m.method); if (h) h(m.params)
      }
    }
    return c
  }

  send(method, params = {}) {
    const id = ++this.id
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej })
      this.ws.send(JSON.stringify({ id, method, params }))
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); rej(new Error(`timeout ${method}`)) } }, 120000)
    })
  }

  once(method) {
    return new Promise(res => { this.handlers.set(method, p => { this.handlers.delete(method); res(p) }) })
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** Phone-shaped viewport so screenshots look like the app, not a desktop site. */
async function phone(c, width = 420, height = 880) {
  await c.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 2, mobile: true,
  })
}

async function go(c, url, settleMs = 6000) {
  await c.send('Page.enable')
  const loaded = c.once('Page.loadEventFired')
  await c.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(90000)])
  await sleep(settleMs)
}

async function evaluate(c, expression) {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval failed')
  return r.result.value
}

/** Click the first element whose visible text matches. RN Web renders divs, so
 *  CSS selectors are useless; text is the only stable handle. */
async function clickText(c, text, { exact = false, tag = '*' } = {}) {
  const ok = await evaluate(c, `(() => {
    const want = ${JSON.stringify(text)}.toLowerCase();
    const els = [...document.querySelectorAll(${JSON.stringify(tag)})];
    const hit = els.filter(e => {
      const t = (e.innerText || '').trim().toLowerCase();
      if (!t) return false;
      return ${exact} ? t === want : t.includes(want);
    }).sort((a, b) => (a.innerText || '').length - (b.innerText || '').length)[0];
    if (!hit) return false;
    hit.scrollIntoView({ block: 'center' });
    const r = hit.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    hit.dispatchEvent(new PointerEvent('pointerdown', opts));
    hit.dispatchEvent(new MouseEvent('mousedown', opts));
    hit.dispatchEvent(new PointerEvent('pointerup', opts));
    hit.dispatchEvent(new MouseEvent('mouseup', opts));
    hit.dispatchEvent(new MouseEvent('click', opts));
    return true;
  })()`)
  return ok
}

/** Set a React-controlled input's value so React's onChange actually fires. */
async function fillInput(c, index, value) {
  return evaluate(c, `(() => {
    const ins = [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null);
    const el = ins[${index}];
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
}

/** Real mouse input at a point, via the browser's own input pipeline. More
 *  faithful than synthesised DOM events, which RN Web's Pressable can ignore. */
async function clickAt(c, x, y) {
  const base = { x, y, button: 'left', clickCount: 1, buttons: 1 }
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base })
  await sleep(60)
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base })
}

/** Locate a pressable by its text, preferring a real <button>, then click it
 *  with true input events at its centre. */
async function press(c, text, { exact = true, nth = 0 } = {}) {
  const box = await evaluate(c, `(() => {
    const want = ${JSON.stringify(text)}.trim().toLowerCase();
    const all = [...document.querySelectorAll('button,[role="button"],div,span,a')];
    const hits = all.filter(e => {
      const t = (e.innerText || '').trim().toLowerCase();
      if (!t) return false;
      if (!(${exact} ? t === want : t.includes(want))) return false;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    // A real button beats a wrapper div with identical text.
    const rank = e => (e.tagName === 'BUTTON' || e.getAttribute('role') === 'button') ? 0 : 1;
    hits.sort((a, b) => rank(a) - rank(b) || (a.innerText||'').length - (b.innerText||'').length);
    const el = hits[${nth}];
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, tag: el.tagName };
  })()`)
  if (!box) return false
  await clickAt(c, box.x, box.y)
  return box.tag
}

async function shot(c, file) {
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  fs.writeFileSync(file, Buffer.from(data, 'base64'))
  return file
}

/** What text is actually on screen — used to verify a step worked. */
async function visibleText(c, max = 600) {
  const t = await evaluate(c, `(document.body.innerText || '').replace(/\\n{2,}/g, '\\n').trim()`)
  return (t || '').slice(0, max)
}

module.exports = { Cdp, phone, go, evaluate, clickText, press, clickAt, fillInput, shot, visibleText, sleep }
