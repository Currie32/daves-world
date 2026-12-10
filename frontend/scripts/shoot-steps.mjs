// Screenshots of every timeline step of one explorer place (both looks where the place offers looks), and a pixel
// comparison of two such sets. Used to prove that a change (e.g. moving a level to a baked package) looks the same.
//   node scripts/shoot-steps.mjs shoot <baseUrl> <placeId> <outDir> [WxH]
//   (baseline.mjs imports `openChrome` and `shootPlace` from here and shoots every place in ONE Chrome under ONE lock hold)
//   node scripts/shoot-steps.mjs diff <dirA> <dirB> [outDir]      (prints, per picture, the share of pixels that differ)
// Environment: STEPS=1,3 (only those steps), STILL=1 (?still: the ambient clock stands still), LAYERS, EXPLORE, CLOSE, NAV, SETTLE_MAX
// (seconds to wait for a still picture, default 8), OVERLAYS=1 (keep the page's labels, panels and buttons; by default the shots show the
// 3D view only, the overlays are hidden with visibility so nothing moves, and the picture is clipped to the 3D stage).
// With STILL=1 each step's camera and fades jump to the step (`__explorer.goToStep(i, { instant: true })`), with no flight.
// scripts/baseline.mjs drives this script for the pinned baseline shots.
// Needs Node 22+ (global WebSocket) and Google Chrome. Software rendering (SwiftShader), never the real GPU.
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
const MAIN = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (MAIN) await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs); an importer (baseline.mjs) takes the lock itself
import { mkdirSync, writeFileSync, readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [mode, a1, a2, a3, a4] = MAIN ? process.argv.slice(2) : [];
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
// every browser this script starts is killed when the script ends, however it ends (a crash used to leave software-rendering
// browsers running for hours)
const browsers = new Set();
const killAll = () => { for (const c of browsers) { try { c.kill('SIGKILL'); } catch { /* gone */ } } };
process.on('exit', killAll);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killAll(); process.exit(130); });
process.on('uncaughtException', e => { console.error(e); killAll(); process.exit(1); });
process.on('unhandledRejection', e => { console.error(e); killAll(); process.exit(1); });

export async function openChrome(W, H) {
  const port = 9900 + Math.floor(Math.random() * 90);
  const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${W},${H}`, `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bxshot-'))}`, 'about:blank']); browsers.add(chrome);
  let page;
  for (let k = 0; k < 160 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { for (let k = 0; k < 40; k++) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.result) return r.result.value; await sleep(250); } throw new Error('page did not answer: ' + e.slice(0, 80)); };
  await send('Page.enable'); await send('Runtime.enable');
  return { chrome, send, ev };
}

// Wait until the picture is still: the engine reports no transition, flight, fade or pending redraw, and two low-quality frames
// 200 ms apart are identical. Capped (SETTLE_MAX seconds, default 8): returns { ms, capped } so the caller can report places that hit
// the cap (a place with an endless animation never settles).
export async function waitStill({ send, ev }, cap = (Number(process.env.SETTLE_MAX) || 8) * 1000) {
  const t0 = Date.now(), frame = async () => (await send('Page.captureScreenshot', { format: 'jpeg', quality: 30 })).data;
  let prev = null, calmOnly = false;
  while (Date.now() - t0 < cap) {
    const why = (await ev('window.__explorer.isTransitioning() ? "transition" : window.__explorer.info().why')) || '';
    if (!/transition|flight|fades|want|playing/.test(why)) {
      const f = await frame();
      if (f === prev) return { ms: Date.now() - t0, capped: false };
      prev = f; calmOnly = true;
    } else prev = null;
    await sleep(200);
  }
  return { ms: Date.now() - t0, capped: true, calmOnly };
}

const HIDE_OVERLAYS = '.bx-root > :not(.bx-stage), .bx-stage > :not(.bx-canvas), .bx-canvas > div { visibility: hidden !important; }';
// the page, loaded fresh in the given tab (about:blank first, so a hash-only change is not a same-document move)
async function load(b, url, placeId) {
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.send('Page.navigate', { url });
  for (let k = 0; k < 600 && !(await b.ev(`!!window.__explorer && window.__explorer.getState().placeId === '${placeId}' && !window.__explorer.isTransitioning()`)); k++) await sleep(100);
  if (!process.env.OVERLAYS) await b.ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(HIDE_OVERLAYS)}; document.head.appendChild(s); return 1; })()`);
}

// Shoots one place into outDir with the browser b (from openChrome, window W x H). Returns { shots: [names], waits: [{ name, ms, capped }] }.
export async function shootPlace(b, base, placeId, outDir, W, H) {
  const { send, ev } = b, out = resolve(outDir); mkdirSync(out, { recursive: true });
  const still = !!process.env.STILL, shots = [], waits = [];
  const take = async name => {
    const w = await waitStill(b); waits.push({ name, ...w });
    // the 3D view only: the picture is clipped to the stage (no site header or footer, no panel area); OVERLAYS=1 shoots the whole page
    const r = process.env.OVERLAYS ? null : await ev('(() => { const r = document.querySelector(".bx-stage").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()');
    writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png', ...(r ? { clip: r } : {}) })).data, 'base64'));
    shots.push(name);
  };
  await load(b, explorerUrl(base, placeId, { nav: process.env.NAV, still: still ? '1' : '' }), placeId);
  // EXPLORE=3,9 shoots the place in explore mode (no dock, motion running) with the ambient clock set to each of those seconds
  // (setClock + pause make it deterministic); the steps are then not shot. Without it the steps are shot as a tour.
  const EXPLORE = (process.env.EXPLORE || '').split(',').filter(Boolean).map(Number);
  if (EXPLORE.length) {
    for (const [k, clk] of EXPLORE.entries()) {
      await ev(`window.__explorer.setPaused(true); window.__explorer.setClock(${clk}); 1`);
      await take(`${placeId}-${W}x${H}-explore${k + 1}`);
    }
    return { shots, waits };
  }
  // the guided steps are a tour: a place opens in explore mode, so start the tour (paused at its first stop)
  await ev('window.__explorer.getState().tourStops > 0 && window.__explorer.startTour(0, { play: false }); 1');
  const st = await ev('window.__explorer.getState()');
  const steps = st.timeline ? st.timeline.steps.length : 0;
  // LAYERS=healthy,alzheimers shoots every step in each layer of a place that has layers
  const LAYERS = (process.env.LAYERS || '').split(',').filter(Boolean); if (!LAYERS.length) LAYERS.push(null);
  // STEPS=1,3 shoots only those steps (1-based): the control shot of baseline.mjs is STEPS=1
  const ONLY = (process.env.STEPS || '').split(',').filter(Boolean).map(Number);
  // with the clock standing still the camera and fades jump to each step; otherwise the guide flies there and we wait for it
  const goStep = i => ev(`window.__explorer.goToStep(${i}${still ? ', { instant: true }' : ''}); window.__explorer.pause(); 1`);
  for (const layer of LAYERS) for (let i = 0; i < Math.max(1, steps); i++) {
    if (layer && i === 0) await ev(`window.__explorer.setLayer('${layer}'); 1`);
    if (ONLY.length && !ONLY.includes(i + 1)) continue;
    if (steps) {
      await goStep(i);
      // a flight starts on the next frame: wait until the guide has taken the step, or the picture would look "still" before it moves
      if (!still) for (let k = 0; k < 30 && (await ev('window.__explorer.info().guideStep')) !== i; k++) await sleep(100);
    }
    const s = await ev('window.__explorer.getState()');
    const looks = s.looks && s.looksHere ? s.looks.map(l => l.id) : [null];
    for (const look of looks) {
      if (look) await ev(`window.__explorer.setLook('${look}'); 1`);
      await take(`${placeId}-${W}x${H}${layer ? '-' + layer : ''}-step${i + 1}${look ? '-' + look : ''}`);
    }
  }
  // close-ups (CLOSE="x,y,z,dist;..." in the place's units): the camera looks straight at each point from `dist` away, in every look;
  // a texture that is magnified here shows compression artefacts that the default views hide
  for (const [k, spec] of (process.env.CLOSE || '').split(';').filter(Boolean).entries()) {
    const [x, y, z, d] = spec.split(',').map(Number);
    const s = await ev('window.__explorer.getState()');
    for (const look of s.looks ? s.looks.map(l => l.id) : [null]) {
      if (look) await ev(`window.__explorer.setLook('${look}'); 1`);
      await ev(`window.__explorer.setCamera([${x}, ${y}, ${z + d}], [${x}, ${y}, ${z}]); 1`);
      await take(`${placeId}-${W}x${H}-close${k + 1}${look ? '-' + look : ''}`);
    }
  }
  return { shots, waits };
}

if (mode === 'shoot') {
  const [base, placeId, outDir, size = '1440x900'] = [a1, a2, a3, a4];
  const [W, H] = size.split('x').map(Number);
  const b = await openChrome(W, H);
  const { shots, waits } = await shootPlace(b, base, placeId, outDir, W, H);
  const capped = waits.filter(w => w.capped);
  if (capped.length) console.log(`${capped.length} shot(s) hit the ${process.env.SETTLE_MAX || 8} s wait cap (the picture was still moving): ${capped.map(w => w.name).join(', ')}`);
  console.log(`${shots.length} screenshots in ${resolve(outDir)}`);
  b.chrome.kill(); process.exit(0);
}

if (mode === 'diff') {
  const [dirA, dirB, outDir] = [resolve(a1), resolve(a2), a3 ? resolve(a3) : null];
  if (outDir) mkdirSync(outDir, { recursive: true });
  const names = readdirSync(dirA).filter(f => f.endsWith('.png'));
  const { chrome, ev } = await openChrome(400, 300);
  let worst = 0;
  for (const n of names) {
    let b64b; try { b64b = readFileSync(join(dirB, n)).toString('base64'); } catch { console.log(n.padEnd(48), 'missing in B'); worst = 1; continue; }
    const b64a = readFileSync(join(dirA, n)).toString('base64');
    // decode both in the page; count pixels whose largest channel difference exceeds 24 (of 255), and draw them red
    const r = await ev(`(async () => {
      const load = s => new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.src = 'data:image/png;base64,' + s; });
      const [A, B] = await Promise.all([load(${JSON.stringify(b64a)}), load(${JSON.stringify(b64b)})]);
      if (A.width !== B.width || A.height !== B.height) return { size: true };
      const c = document.createElement('canvas'); c.width = A.width; c.height = A.height; const g = c.getContext('2d');
      g.drawImage(A, 0, 0); const da = g.getImageData(0, 0, c.width, c.height);
      g.drawImage(B, 0, 0); const db = g.getImageData(0, 0, c.width, c.height);
      let n = 0, sum = 0; const o = g.createImageData(c.width, c.height);
      for (let i = 0; i < da.data.length; i += 4) {
        const d = Math.max(Math.abs(da.data[i] - db.data[i]), Math.abs(da.data[i + 1] - db.data[i + 1]), Math.abs(da.data[i + 2] - db.data[i + 2]));
        sum += d; const big = d > 24; if (big) n++;
        const v = da.data[i] * 0.3 + da.data[i + 1] * 0.59 + da.data[i + 2] * 0.11;
        o.data[i] = big ? 255 : v * 0.5 + 127; o.data[i + 1] = big ? 0 : v * 0.5 + 127; o.data[i + 2] = big ? 0 : v * 0.5 + 127; o.data[i + 3] = 255;
      }
      g.putImageData(o, 0, 0);
      return { share: n / (da.data.length / 4), mean: sum / (da.data.length / 4), png: c.toDataURL('image/png').slice(22) };
    })()`);
    if (r.size) { console.log(n.padEnd(48), 'different sizes'); worst = 1; continue; }
    worst = Math.max(worst, r.share);
    console.log(n.padEnd(48), `${(r.share * 100).toFixed(3)}% of pixels differ by more than 24/255; mean difference ${r.mean.toFixed(2)}/255`);
    if (outDir) writeFileSync(join(outDir, n.replace('.png', '-diff.png')), Buffer.from(r.png, 'base64'));
  }
  chrome.kill(); process.exit(worst > 0.01 ? 1 : 0);
}

if (MAIN) {
  console.log('usage: shoot <baseUrl> <placeId> <outDir> [WxH] | diff <dirA> <dirB> [outDir]');
  process.exit(2);
}
