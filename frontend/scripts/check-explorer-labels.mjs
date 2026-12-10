// Checks every explorer place and timeline step for overlay problems, in a real (headless) browser:
//   - a label whose target is not drawn and visible from the camera (it would point at nothing)
//   - a label, note or live mark that could not be placed (hidden)
//   - any two text boxes that overlap, or a box over the page's bars, or outside the 3D view
//   - a label marked `above` that is not above its line (e.g. a lab-probe label inside the cell)
// Usage: (dev server running) node scripts/check-explorer-labels.mjs [baseUrl] [--sizes=1440x900,1100x820] [--only=place]
// With --measure-sizes it checks nothing: it reads the engine's own view size (api.info().view) at each --sizes window, for a place with a
// timeline and one without, and writes src/lib/explorer/labelSizes.json (the sizes the pin tool and the fast label check use).
// Known problems: scripts/label-known.json lists problems that are understood and not fixed yet (place, size, layer, step, kind, label
// text, a reason and a date). They are reported separately as "known"; the exit code and the "problems" count cover only new ones. A
// known entry that no longer occurs is reported as "fixed: remove it". Only entries whose place and size were checked in this run count.
// Needs Node 22+ (global WebSocket) and Google Chrome. Uses software rendering, so it never touches the GPU
// your own browser is using. Exits 1 if any problem is found; screenshots of failures go to ./label-check/.
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const base = args.find(a => a.startsWith('http')) || 'http://127.0.0.1:5173';
const sizes = (args.find(a => a.startsWith('--sizes='))?.slice(8) || '1440x900,1100x820').split(',').map(s => s.split('x').map(Number));
const measure = args.includes('--measure-sizes');
const measured = [];
const only = args.find(a => a.startsWith('--only='))?.slice(7);
const OUT = join(process.cwd(), 'label-check'); mkdirSync(OUT, { recursive: true });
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

const problems = [];
let checked = 0;
const checkedPlaces = new Set();   // `${W}x${H} ${place}` that ran to the end (a known entry is judged only for these)
const KNOWN_PATH = fileURLToPath(new URL('./label-known.json', import.meta.url));
const known = existsSync(KNOWN_PATH) ? JSON.parse(readFileSync(KNOWN_PATH, 'utf8')).known || [] : [];

// one headless browser (software rendering). If it dies or drops the connection, every pending call fails at once with a
// clear message, instead of the script waiting for an answer that never comes.
async function openBrowser(W, H) {
  const port = 9600 + Math.floor(Math.random() * 300);
  const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${W},${H}`, `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bxcheck-'))}`, 'about:blank']); browsers.add(chrome);
  let page;
  for (let k = 0; k < 40 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
  if (!page) { chrome.kill(); throw new Error('the browser did not start'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0, closed = null; const pending = new Map(), errors = [];
  const fail = why => { if (closed) return; closed = why; for (const q of pending.values()) q.reject(new Error(why)); pending.clear(); };
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || '').slice(0, 200)); });
  ws.addEventListener('close', () => fail('the browser closed the connection (it may have crashed)'));
  chrome.on('exit', code => fail(`the browser exited (code ${code})`));
  const send = (method, params = {}) => new Promise((resolve, reject) => { if (closed) { reject(new Error(closed)); return; } const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
  // an evaluation can come back without a result while the page is still (re)loading or its context is replaced (a dev-server reload);
  // wait and ask again instead of crashing. A page error is retried too (a reload briefly removes window.__explorer); it is reported
  // only if it persists for 10 s
  const ev = async e => { let err = null; for (let k = 0; k < 40; k++) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.exceptionDetails) err = r.exceptionDetails.exception?.description || r.exceptionDetails.text; else if (r && r.result) return r.result.value; await sleep(250); } throw new Error(err ? 'the page threw: ' + err.slice(0, 400) : 'page did not answer: ' + e.slice(0, 80)); };
  const shot = async name => writeFileSync(join(OUT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await send('Page.enable'); await send('Runtime.enable');
  return { send, ev, shot, errors, close: () => { if (!closed) closed = 'closed'; try { ws.close(); } catch { /* already closed */ } chrome.kill(); } };
}

// checks one place in its own browser; returns its problems (nothing is recorded if the browser dies part way)
async function checkPlace(b, W, H, pid) {
  const { ev, shot, errors } = b;
  const problems = [];
  let checked = 0;
  await b.send('Page.navigate', { url: explorerUrl(base, pid) });
  for (let k = 0; k < 240 && !(await ev(`!!window.__explorer && window.__explorer.getState().placeId === '${pid}' && !window.__explorer.isTransitioning()`)); k++) await sleep(250);   // a packaged level loads first
  await sleep(400);
  // the steps are a tour now (a place opens in explore mode): open it, paused at its first stop, as the old guided mode was
  await ev('window.__explorer.getState().tourStops > 0 && window.__explorer.startTour(0, { play: false })');
  await sleep(300);
  // wait until the camera stops moving (guided flights are slow under software rendering)
  const SETTLE_MAX = Number(process.env.SETTLE_MAX) || 400;   // raise it when the machine is busy and frames are slow
  const settle = async () => { for (let k = 0; k < SETTLE_MAX; k++) { await sleep(150); const why = (await ev('window.__explorer.info().why')) || ''; if (!/flight|transition|fades|want/.test(why) && !(await ev('window.__explorer.isTransitioning()'))) return; } };   // wait until the engine is idle: no camera flight, no fade, no pending frames
  const st = await ev('window.__explorer.getState()');
  const cases = st.timeline ? st.timeline.steps.flatMap((s, i) => [[i, s.t0 + (s.t1 - s.t0) * 0.5, s.title], [i, s.t0 + (s.t1 - s.t0) * 0.8, s.title]]) : [[null, null, 'default view']];
  // a place with layers (Healthy / Alzheimer's) is checked in each layer: labels, parts and the scene differ between them
  const layers = st.hasLayers ? ['healthy', 'alzheimers'] : [null];
  let curLayer = st.hasLayers ? 'healthy' : null;
  for (const layerName of layers) for (const [si, t, title] of cases) {
    if (layerName && layerName !== curLayer) { await ev(`window.__explorer.setLayer('${layerName}')`); curLayer = layerName; await sleep(800); await settle(); }
    // the guide flies the camera to the step once it has started (it waits a moment after a place is entered)
    if (si !== null) { await ev(`window.__explorer.goToStep(${si})`); for (let k = 0; k < SETTLE_MAX && (await ev('window.__explorer.info().guideStep')) !== si; k++) await sleep(150); await settle(); await ev(`window.__explorer.setTime(${t})`); }
    await settle();
    // the overlay is laid out on the next drawn frame; wait until the report stops changing
    let rep = null, prev = '';
    let same = 0; for (let k = 0; k < 60 && same < 4; k++) { await sleep(500); rep = await ev('window.__explorer.labelReport()'); const sig = JSON.stringify(rep.map(r => [r.kind, r.text, r.shown, r.targetOk, r.box && Math.round(r.box.x / 8), r.box && Math.round(r.box.y / 8)])); same = sig === prev && !/flight|transition|fades|want/.test((await ev('window.__explorer.info().why')) || '') ? same + 1 : 0; prev = sig; }   // stable for 4 polls in a row (a slow machine may not have drawn a frame between two polls)
    // step labels must stay still while the step plays: play for half a second and compare the boxes (at most 2 px)
    let drift = [];
    if (si !== null && Math.abs(t - (st.timeline.steps[si].t0 + (st.timeline.steps[si].t1 - st.timeline.steps[si].t0) * 0.5)) < 1e-6) {
      await ev('window.__explorer.play()'); await sleep(500);
      const rep2 = await ev('window.__explorer.labelReport()'); await ev('window.__explorer.pause()');
      for (const r of rep) {
        if (r.kind !== 'label' && r.kind !== 'note') continue;
        const r2 = rep2.find(x => x.kind === r.kind && x.text === r.text);
        if (r.box && r2 && r2.box && (Math.abs(r.box.x - r2.box.x) > 2 || Math.abs(r.box.y - r2.box.y) > 2)) drift.push(`"${r.text}": its box moved while the step played (${Math.round(r.box.x)},${Math.round(r.box.y)} to ${Math.round(r2.box.x)},${Math.round(r2.box.y)})`);
        else if (r.box && r2 && !r2.box) drift.push(`"${r.text}": its box disappeared while the step played`);
      }
    }
    checked++;
    const where = `${W}x${H} ${pid}${layerName ? ` [${layerName}]` : ''}${si !== null ? ` step ${si + 1} "${title}" t=${t.toFixed(2)}` : ''}`;
    const local = drift.map(m => ({ kind: 'drift', text: m.match(/^"(.*?)":/)?.[1] ?? '', msg: m }));
    const at = { size: `${W}x${H}`, place: pid, layer: layerName, step: si !== null ? si + 1 : null, t };
    const view = await ev(`(() => { const c = document.querySelector('.bx-canvas canvas').getBoundingClientRect(); return { w: c.width, h: c.height }; })()`);
    for (const r of rep) {
      if ((r.kind === 'label' || r.kind === 'note') && !r.targetOk) local.push({ kind: 'target-hidden', text: r.text, msg: `"${r.text}": its target is not visible from the camera (would point at nothing)` });
      else if ((r.kind === 'label' || r.kind === 'note' || r.kind === 'mark') && !r.shown) local.push({ kind: 'hidden', text: r.text, msg: `"${r.text}": no free space to place it (hidden)` });
      if (r.box && r.kind !== 'ui' && (r.box.x < 0 || r.box.y < 0 || r.box.x + r.box.w > view.w + 1 || r.box.y + r.box.h > view.h + 1)) local.push({ kind: 'outside', text: r.text, msg: `"${r.text}": outside the 3D view` });
    }
    const boxes = rep.filter(r => r.box && (r.shown || r.kind === 'ui'));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box, b = boxes[j].box;
      if (boxes[i].kind === 'ui' && boxes[j].kind === 'ui') continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) local.push({ kind: 'overlap', text: boxes[i].text || boxes[i].kind, by: boxes[j].text || boxes[j].kind, msg: `"${boxes[i].text || boxes[i].kind}" overlaps "${boxes[j].text || boxes[j].kind}"` });
    }
    // a ring must not sit under any text box
    for (const r of rep.filter(x => x.kind === 'label' && x.shown && x.target)) for (const b of boxes) {
      if (b === r) continue;
      const [x, y] = r.target;
      if (x > b.box.x - 2 && x < b.box.x + b.box.w + 2 && y > b.box.y - 2 && y < b.box.y + b.box.h + 2) local.push({ kind: 'covered', text: r.text, by: b.text || b.kind, msg: `target of "${r.text}" is covered by "${b.text || b.kind}"` });
    }
    if (local.length) {
      const name = `${W}x${H}_${pid}${layerName ? '_' + layerName : ''}_${si ?? 'default'}_${t ? t.toFixed(1) : ''}`.replace(/[^\w.-]/g, '_');
      await shot(name);
      problems.push(...local.map(m => ({ ...at, ...m, msg: `${where}: ${m.msg}  [${name}.png]` })));
    }
  }
  if (errors.length) problems.push(...errors.map(e => ({ size: `${W}x${H}`, place: pid, kind: 'error', text: e, msg: `${W}x${H} ${pid}: page error: ${e}` })));
  return { problems, checked };
}

for (const [W, H] of sizes) {
  // every place reachable: walk the registry through the breadcrumb API
  const b = await openBrowser(W, H);
  const { ev } = b;
  await b.send('Page.navigate', { url: explorerUrl(base, 'brain') });
  for (let k = 0; k < 80 && !(await ev('!!window.__explorer')); k++) await sleep(250);
  const ids = await ev(`(async () => { const seen = []; const q = ['brain']; while (q.length) { const p = q.shift(); if (seen.includes(p)) continue; seen.push(p); window.__explorer.goTo(p, { instant: true }); for (let k = 0; k < 300 && window.__explorer.getState().placeId !== p; k++) await new Promise(r => setTimeout(r, 50));   /* a packaged level loads first */ await new Promise(r => setTimeout(r, 50)); for (const c of window.__explorer.getState().children) q.push(c.id); } return seen; })()`);
  // places with no parent yet (detached, e.g. the DNA level) are not reached by walking down from brain: add every registered place (the dev server serves the page's own registry module)
  for (const id of (await ev("import('/src/lib/explorer/registry.js').then(m => m.all().map(p => p.id))")) || []) if (!ids.includes(id)) ids.push(id);
  if (only && !ids.includes(only)) ids.push(only);   // a place named with --only is checked even if the walk from brain did not reach it (detached places)
  if (process.env.SHOW_IDS) console.log('places:', ids.join(','));
  if (measure) {
    // the engine's view is smaller than the window: the page's header, and a caption / timeline dock when the place has a timeline
    const row = { window: [W, H], timeline: null, noTimeline: null };
    for (const pid of ids) {
      await ev(`window.__explorer.goTo('${pid}', { instant: true })`); for (let k = 0; k < 300 && (await ev('window.__explorer.getState().placeId')) !== pid; k++) await sleep(100); await sleep(300);
      const hasTl = !!(await ev('!!window.__explorer.getState().timeline'));
      const key = hasTl ? 'timeline' : 'noTimeline';
      // the page lays itself out for a moment after a move: read until the view is the canvas and has not changed for three reads
      let view, canvas, same = 0, prevSig = '';
      for (let k = 0; k < 40 && same < 3; k++) { await sleep(700); view = await ev('window.__explorer.info().view'); canvas = await ev(`(() => { const c = document.querySelector('.bx-canvas canvas').getBoundingClientRect(); return [Math.floor(c.width), Math.floor(c.height)]; })()`); const sig = JSON.stringify([view, canvas]); same = sig === prevSig && view[0] === canvas[0] && view[1] === canvas[1] ? same + 1 : 0; prevSig = sig; }
      if (process.env.MEASURE_ALL) console.log(W, H, pid, key, 'view', view, 'canvas', canvas);
      if (!row[key]) row[key] = { place: pid, view };
      if (row.timeline && row.noTimeline && !process.env.MEASURE_ALL) break;
    }
    measured.push(row); b.close(); continue;
  }
  b.close();
  // each place in a fresh browser (bounded memory; a crash costs one place, which is retried once)
  for (const pid of ids) {
    if (only && pid !== only) continue;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const pb = await openBrowser(W, H);
      try {
        const r = await checkPlace(pb, W, H, pid);
        problems.push(...r.problems); checked += r.checked; checkedPlaces.add(`${W}x${H} ${pid}`);
        console.log(`${W}x${H} ${pid}: ${r.checked} views, ${r.problems.length} problem(s)`);
        pb.close(); break;
      } catch (e) {
        pb.close();
        console.log(`${W}x${H} ${pid}: ${e.message}${attempt === 1 ? '; retrying in a fresh browser' : ''}`);
        if (attempt === 2) problems.push({ size: `${W}x${H}`, place: pid, kind: 'error', text: e.message, msg: `${W}x${H} ${pid}: could not be checked: ${e.message}` });
      }
    }
  }
}
if (measure) {
  const out = { comment: `Engine view sizes (api.info().view, CSS px) read in headless Chrome (software rendering) by scripts/check-explorer-labels.mjs --measure-sizes. "timeline" is for a place with a timeline (caption and timeline dock shown), "noTimeline" for one without. Do not edit by hand.`, sizes: measured };
  writeFileSync(fileURLToPath(new URL('../src/lib/explorer/labelSizes.json', import.meta.url)), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(measured)); process.exit(0);
}
console.log(`Checked ${checked} views.`);
// a known entry matches a problem when every field it gives is equal (a missing `layer`/`step`/`by`/`t` matches any)
const same = (k, p) => k.size === p.size && k.place === p.place && k.kind === p.kind && k.text === p.text
  && (k.layer === undefined || (k.layer ?? null) === (p.layer ?? null)) && (k.step === undefined || k.step === p.step)
  && (k.by === undefined || k.by === p.by) && (k.t === undefined || (p.t != null && Math.abs(k.t - p.t) < 0.05));
const knownHits = [], fresh = [];
for (const p of problems) { const k = known.find(k => same(k, p)); if (k) knownHits.push({ p, k }); else fresh.push(p); }
const fixed = known.filter(k => !k.intermittent && checkedPlaces.has(`${k.size} ${k.place}`) && !problems.some(p => same(k, p)));
if (knownHits.length) console.log(`${knownHits.length} known problem(s) (scripts/label-known.json):\n` + knownHits.map(({ p, k }) => ` - ${p.msg}\n     known since ${k.date}: ${k.reason}`).join('\n'));
if (fixed.length) console.log(`${fixed.length} known entr${fixed.length === 1 ? 'y' : 'ies'} no longer occur${fixed.length === 1 ? 's' : ''}; fixed: remove ${fixed.length === 1 ? 'it' : 'them'} from scripts/label-known.json:\n` + fixed.map(k => ` - ${k.size} ${k.place}${k.layer ? ` [${k.layer}]` : ''} step ${k.step ?? '-'} ${k.kind} "${k.text}"`).join('\n'));
if (fresh.length) { console.log(`${fresh.length} problem(s):\n` + fresh.map(p => ' - ' + p.msg).join('\n')); process.exit(1); }
console.log(knownHits.length ? `No new overlay problems (${knownHits.length} known).` : 'No overlay problems.');
process.exit(0);
