// Screenshots of every timeline step of one explorer place (both looks where the place offers looks), and a pixel
// comparison of two such sets. Used to prove that a change (e.g. moving a level to a baked package) looks the same.
//   node scripts/shoot-steps.mjs shoot <baseUrl> <placeId> <outDir> [WxH]
//   node scripts/shoot-steps.mjs diff <dirA> <dirB> [outDir]      (prints, per picture, the share of pixels that differ)
// Environment: STEPS=1,3 (only those steps), STILL=1 (?still: the ambient clock stands still), LAYERS, EXPLORE, CLOSE, NAV, SETTLE_MAX.
// scripts/baseline.mjs drives this script for the pinned baseline shots.
// Needs Node 22+ (global WebSocket) and Google Chrome. Software rendering (SwiftShader), never the real GPU.
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdirSync, writeFileSync, readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [mode, a1, a2, a3, a4] = process.argv.slice(2);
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

async function openChrome(W, H) {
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

// wait until nothing moves except endless animations (e.g. signals running along fibres): no flight, transition or fade
async function settle(ev, ms = 1500) {
  let calm = 0;
  for (let k = 0; k < (Number(process.env.SETTLE_MAX) || 400) && calm < ms; k += 1) {   // SETTLE_MAX: iterations to wait (raise it when the machine is busy and frames are slow)
    await sleep(100);
    const why = (await ev('window.__explorer.isTransitioning() ? "transition" : window.__explorer.info().why')) || '';
    calm = /transition|flight|fades|want/.test(why) ? 0 : calm + 100;
  }
}

if (mode === 'shoot') {
  const [base, placeId, outDir, size = '1440x900'] = [a1, a2, a3, a4];
  const [W, H] = size.split('x').map(Number);
  const out = resolve(outDir); mkdirSync(out, { recursive: true });
  const { chrome, send, ev } = await openChrome(W, H);
  await send('Page.navigate', { url: explorerUrl(base, placeId, { nav: process.env.NAV, still: process.env.STILL ? '1' : '' }) });
  for (let k = 0; k < 160 && !(await ev(`!!window.__explorer && window.__explorer.getState().placeId === '${placeId}' && !window.__explorer.isTransitioning()`)); k++) await sleep(250);
  await sleep(2500);
  // EXPLORE=3,9 shoots the place in explore mode (no dock, motion running) with the ambient clock set to each of those seconds
  // (setClock + pause make it deterministic); the steps are then not shot. Without it the steps are shot as a tour.
  const EXPLORE = (process.env.EXPLORE || '').split(',').filter(Boolean).map(Number);
  if (EXPLORE.length) {
    const shots = [];
    for (const [k, clk] of EXPLORE.entries()) {
      await ev(`window.__explorer.setPaused(true); window.__explorer.setClock(${clk}); 1`);
      await sleep(600); await settle(ev, 1000);
      const name = `${placeId}-${W}x${H}-explore${k + 1}`;
      writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      shots.push(name);
    }
    console.log(`${shots.length} explore screenshots in ${out}`);
    chrome.kill(); process.exit(0);
  }
  // the guided steps are a tour: a place opens in explore mode, so start the tour (paused at its first stop)
  await ev('window.__explorer.getState().tourStops > 0 && window.__explorer.startTour(0, { play: false }); 1');
  await sleep(600);
  const st = await ev('window.__explorer.getState()');
  const steps = st.timeline ? st.timeline.steps.length : 0;
  const shots = [];
  // LAYERS=healthy,alzheimers shoots every step in each layer of a place that has layers
  const LAYERS = (process.env.LAYERS || '').split(',').filter(Boolean); if (!LAYERS.length) LAYERS.push(null);
  // STEPS=1,3 shoots only those steps (1-based): the control shot of baseline.mjs is STEPS=1
  const ONLY = (process.env.STEPS || '').split(',').filter(Boolean).map(Number);
  for (const layer of LAYERS) for (let i = 0; i < Math.max(1, steps); i++) {
    if (layer && i === 0) { await ev(`window.__explorer.setLayer('${layer}'); 1`); await sleep(800); await settle(ev, 1000); }
    if (ONLY.length && !ONLY.includes(i + 1)) continue;
    if (steps) await ev(`window.__explorer.goToStep(${i}); window.__explorer.pause(); 1`);
    await sleep(600); await settle(ev);
    const s = await ev('window.__explorer.getState()');
    const looks = s.looks && s.looksHere ? s.looks.map(l => l.id) : [null];
    for (const look of looks) {
      if (look) { await ev(`window.__explorer.setLook('${look}'); 1`); await sleep(400); await settle(ev, 1000); }
      const name = `${placeId}-${W}x${H}${layer ? '-' + layer : ''}-step${i + 1}${look ? '-' + look : ''}`;
      writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      shots.push(name);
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
      await sleep(600); await settle(ev, 1000);
      const name = `${placeId}-${W}x${H}-close${k + 1}${look ? '-' + look : ''}`;
      writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      shots.push(name);
    }
  }
  console.log(`${shots.length} screenshots in ${out}`);
  chrome.kill(); process.exit(0);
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

console.log('usage: shoot <baseUrl> <placeId> <outDir> [WxH] | diff <dirA> <dirB> [outDir]');
process.exit(2);
