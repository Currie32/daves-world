// Checks the Body Explorer's flight limits (nav.bounds) in a real headless browser (software rendering):
// for each place, (1) the opening camera is inside the bounds, (2) holding W then S for ~3 s of page time ends inside the bounds
// (plus a spring tolerance of 5 % of the bounds size), (3) wheeling out never changes the level: the camera stops at the bounds, a place with a parent then shows the
// "Up" edge button and a click goes to the parent (the root shows none). Screenshots go to the output directory.
//   node scripts/check-explorer-bounds.mjs <baseUrl> [outDir] [--only=a,b]
// Needs Node 22+ (global WebSocket) and Google Chrome. Exits 1 if any place fails.
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const pos = args.filter(a => !a.startsWith('--'));
const base = pos[0] || 'http://127.0.0.1:5173';
const OUT = resolve(pos[1] || 'bounds-check');
const only = args.find(a => a.startsWith('--only='))?.slice(7).split(',');
const PLACES = (only || ['synapse', 'neuronCell', 'mitochondrion', 'nucleosome', 'dna', 'brain']);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = Number(process.env.BX_W) || 900, H = Number(process.env.BX_H) || 620
const SETTLEF = Number(process.env.BX_SETTLEF) || 3;   // frames per settle step
const KEYF = Number(process.env.BX_KEYF) || 20, WHEELF = Number(process.env.BX_WHEELF) || 40;   // frames of a held key / of wheel notches;
mkdirSync(OUT, { recursive: true });

const port = 9300 + Math.floor(Math.random() * 90);
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${W},${H}`, `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bxbounds-'))}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'] });
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch { /* gone */ } };
process.on('exit', killChrome);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { killChrome(); process.exit(130); });

let page;
for (let k = 0; k < 160 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { for (let k = 0; k < 60; k++) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.result) return r.result.value; await sleep(250); } throw new Error('page did not answer'); };
// Frames are slow under software rendering and the engine clamps each frame's step to 0.1 s, so the checks count frames (a
// requestAnimationFrame counter) instead of seconds: 30 frames of a held key is about 3 s of flight.
const frames = n => ev(`new Promise(res => { if (window.__bxf === undefined) { window.__bxf = 0; const tick = () => { window.__bxf++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); } const t = window.__bxf + ${n}; const lim = performance.now() + 240000; const f = () => (window.__bxf >= t || performance.now() > lim) ? res(window.__bxf) : requestAnimationFrame(f); requestAnimationFrame(f); })`);
const shot = async name => { writeFileSync(join(OUT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
const key = (type, code, k) => ev(`window.dispatchEvent(new KeyboardEvent('${type === 'keyDown' ? 'keydown' : 'keyup'}', { code: '${code}', key: '${k}', bubbles: true, cancelable: true })); 1`);
const state = () => ev('(() => { try { return JSON.stringify({ p: window.__explorer.getState().placeId, t: window.__explorer.isTransitioning(), cam: window.__explorer.cameraPose().pos, why: window.__explorer.info().why }); } catch (e) { return JSON.stringify({ err: String(e) }); } })()').then(JSON.parse);
const BOUNDS_JS = id => `(async () => { const r = await import('/src/lib/explorer/registry.js'); const p = r.get('${id}'); return JSON.stringify({ b: p.nav && p.nav.bounds || null, target: p.camera.target, parent: p.parent || null }); })()`;

// distance outside the bounds, and the bounds' size (diameter or box diagonal)
function outside(b, tgt, c) {
  if (b.min && b.max) {
    const d = [0, 1, 2].map(i => Math.max(b.min[i] - c[i], 0, c[i] - b.max[i]));
    return { out: Math.hypot(...d), size: Math.hypot(...[0, 1, 2].map(i => b.max[i] - b.min[i])) };
  }
  const ctr = b.center || tgt;
  return { out: Math.max(0, Math.hypot(...[0, 1, 2].map(i => c[i] - ctr[i])) - b.radius), size: 2 * b.radius };
}
const fmt = v => v.map(x => +x.toPrecision(4)).join(',');

await send('Page.enable'); await send('Runtime.enable');
let fails = 0;
for (const place of PLACES) {
  const notes = []; let ok = true;
  try {
    await send('Page.navigate', { url: explorerUrl(base, place) });
    await send('Page.reload');
    // a deep link flies down through the parent places, which is slow under software rendering: wait up to 20 minutes
    const until = Date.now() + 20 * 60 * 1000;
    while (!(await ev(`!!window.__explorer && window.__explorer.getState().placeId === '${place}' && !window.__explorer.isTransitioning()`).catch(() => false))) {
      if (Date.now() > until) throw new Error('never reached the place');
      await sleep(1000);
    }
    const meta = JSON.parse(await ev(BOUNDS_JS(place)));
    if (!meta.b) throw new Error('no nav.bounds');
    // settle: no opening flight or transition for a few frames
    for (let k = 0; k < 40; k++) { await frames(SETTLEF); const s = await state(); if (!s.t && !/flight|transition/.test(s.why || '')) break; }
    await frames(SETTLEF);
    // (1) opening view
    let s = await state(); if (s.p !== place) throw new Error('opening place is ' + s.p);
    let o = outside(meta.b, meta.target, s.cam);
    const tol = 0.05 * o.size;
    const c1 = o.out <= 0; ok = ok && c1; notes.push(`start ${fmt(s.cam)} out=${o.out.toPrecision(3)} ${c1 ? 'in' : 'OUTSIDE'}`);
    await shot(`${place}-0-start`);
    // (2) W then S (a frame steps at most 0.1 s, so 20 frames is about 2 s of flight)
    await key('keyDown', 'KeyW', 'w'); await frames(KEYF); await key('keyUp', 'KeyW', 'w');
    s = await state(); const afterW = s.cam; const oW = outside(meta.b, meta.target, s.cam);
    await shot(`${place}-1-after-W`);
    await key('keyDown', 'KeyS', 's'); await frames(KEYF); await key('keyUp', 'KeyS', 's');
    await frames(10);
    s = await state(); o = outside(meta.b, meta.target, s.cam);
    const c2 = oW.out <= tol && o.out <= tol && s.p === place; ok = ok && c2;
    notes.push(`W end ${fmt(afterW)} out=${oW.out.toPrecision(3)}; S end ${fmt(s.cam)} out=${o.out.toPrecision(3)} tol=${tol.toPrecision(3)} ${c2 ? 'ok' : (s.p !== place ? 'LEFT PLACE ' + s.p : 'OUTSIDE')}`);
    await shot(`${place}-2-after-WS`);
    // (3) wheel out, one notch a frame, for up to WHEELF frames
    const rect = JSON.parse(await ev('(() => { const r = document.querySelector("canvas").getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()'));
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
    let left = null, last = null, still = 0;
    for (let k = 0; k < WHEELF; k++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rect.x, y: rect.y, deltaX: 0, deltaY: 300 });
      await frames(1); s = await state();
      if (s.p !== place) { left = s.p; break; }
      if (last && Math.hypot(...s.cam.map((v, i) => v - last[i])) < 1e-9 * o.size) still++; else still = 0;
      last = s.cam;
    }
    if (left) {
      ok = false; notes.push(`wheel out CHANGED THE LEVEL -> ${left} (levels change only by a button)`);
    } else {
      // the wheel can push past the bounds while it is turning; once released the camera must spring back inside, and the level must not change
      const peak = outside(meta.b, meta.target, s.cam);
      for (let k = 0; k < 60; k++) { await frames(2); s = await state(); o = outside(meta.b, meta.target, s.cam); if (o.out <= tol) break; }
      const c3 = o.out <= tol && s.p === place; ok = ok && c3;
      notes.push(`wheel out stayed ${s.p}; at release cam ${fmt(last)} out=${peak.out.toPrecision(3)} (${(100 * peak.out / o.size).toFixed(0)}% of size), after springing back cam ${fmt(s.cam)} out=${o.out.toPrecision(3)} ${c3 ? 'ok' : 'OUTSIDE after release'}`);
      // held at the edge: a place with a parent offers the "Up" button, and a click goes to the parent; the root offers none
      const edgeShown = () => ev('(() => { const b = document.querySelector(\'[data-bx="edge-up"]\'); return !!b && b.style.opacity === \'1\'; })()');
      let shown = false;
      for (let k = 0; k < 80 && !shown; k++) { await frames(3); shown = await edgeShown(); }
      await shot(`${place}-3-after-wheel`);
      if (meta.parent) {
        const c4 = shown; ok = ok && c4; notes.push(`edge button ${shown ? 'shown' : 'MISSING'}`);
        if (shown) {
          await ev('document.querySelector(\'[data-bx="edge-up"]\').click(); 1');
          let to = null;
          for (let k = 0; k < 120; k++) { await frames(3); s = await state(); if (s.p !== place) { to = s.p; break; } }
          const c5 = to === meta.parent; ok = ok && c5; notes.push(`click -> ${to} (parent ${meta.parent}) ${c5 ? 'ok' : 'WRONG'}`);
          for (let k = 0; k < 40; k++) { await frames(3); if (!(await state()).t) break; }
        }
      } else { const c4 = !shown; ok = ok && c4; notes.push(`root: no edge button ${c4 ? 'ok' : 'SHOWN'}`); }
    }
  } catch (e) { ok = false; notes.push('error: ' + e.message); }
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${place}: ${notes.join(' | ')}`);
}
killChrome();
process.exit(fails ? 1 : 0);
