// Like shoot-zoom.mjs but in real time, and first close up on the child's anchor in the parent (so the parent's own picture of what the zoom
// continues can be compared with the child's). Usage: node scripts/shoot-anchor-zoom.mjs <baseUrl> <outDir> [WxH] [parentDist] [look]
// Frames of the zoom from one explorer place into its child, captured continuously through the transition and for a few seconds after
// arrival (to check that the child shows the same object as its parent). Needs Node 22+ and Google Chrome; software rendering only.
//   node scripts/shoot-zoom.mjs <baseUrl> <fromPlace> <step> <toPlace> <outDir> [WxH] [afterMs] [everyMs] [look]
// The page runs on virtual time (a frame every `everyMs`, default 150, of page time however slow the software renderer is).
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [base, outDir, size = '1440x900', parentDist = '1.6', look = ''] = process.argv.slice(2);
// STEP (zero-based step of the parent that holds the link), TO (the child), ANCHOR ('<module under levels/>:<export>'), DIR (the child's camera, x,y,z) and WIDE
// (the factor on that camera for the last picture) default to the transport level; for the mitochondrion: STEP=3 TO=mitochondrion ANCHOR=mitochondrion/anchor.js:MITO_ANCHOR DIR=24.3,10.2,228.5 WIDE=1.2
const from = 'neuronCell', step = Number(process.env.STEP ?? 4), to = process.env.TO || 'transport';
const [anchorModule, anchorExport] = (process.env.ANCHOR || 'transport/anchor.js:TRANSPORT_ANCHOR').split(':');
const CHILD_DIR = (process.env.DIR || '6.03,2.53,56.69').split(',').map(Number), WIDE = Number(process.env.WIDE ?? 1.45);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [W, H] = size.split('x').map(Number);
const port = 9900 + Math.floor(Math.random() * 90);
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${W},${H}`, `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bxzoom-'))}`, 'about:blank']);
let page;
for (let k = 0; k < 40 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
let onBudget = null;
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } else if (m.method === 'Emulation.virtualTimeBudgetExpired' && onBudget) { const f = onBudget; onBudget = null; f(); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { for (let k = 0; k < 40; k++) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.result) return r.result.value; await sleep(250); } throw new Error('page did not answer'); };
await send('Page.enable'); await send('Runtime.enable');
const out = resolve(outDir); mkdirSync(out, { recursive: true });
await send('Page.navigate', { url: explorerUrl(base, from) });
for (let k = 0; k < 200 && !(await ev(`!!window.__explorer && window.__explorer.getState().placeId === '${from}' && !window.__explorer.isTransitioning()`)); k++) await sleep(250);
await sleep(2500);
await ev(`window.__explorer.goToStep(${step}); window.__explorer.pause(); 1`);
if (look) await ev(`window.__explorer.setLook('${look}'); 1`);
await sleep(1500);
for (let k = 0; k < 100; k++) { const why = (await ev('window.__explorer.info().why')) || ''; if (!/flight|transition/.test(why)) break; await sleep(200); }
await sleep(800);
const advance = ms => new Promise(r => { onBudget = r; send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: ms }); });

// the parent close up on the anchor: the camera looks along the child's default viewing direction at the anchor point (micrometres)
const A = JSON.parse(await ev(`(async () => { const m = await import('/src/lib/explorer/levels/${anchorModule}'); return JSON.stringify(m.${anchorExport}.at); })()`));
const dir = CHILD_DIR, dl = Math.hypot(...dir), d = Number(parentDist);
const shot = async name => writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
await ev(`window.__explorer.setCamera([${A.map((x, i) => x + dir[i] / dl * d).join(',')}], [${A.join(',')}]); 1`);
await sleep(3500);
await shot('00-parent-close');
await ev(`window.__explorer.goTo('${to}'); 1`);
for (let k = 0; k < 30; k++) { await sleep(300); await shot(String(k + 1).padStart(2, '0') + '-zoom'); const st = JSON.parse(await ev('JSON.stringify({ p: window.__explorer.getState().placeId, t: window.__explorer.isTransitioning() })')); if (st.p === to && !st.t && k > 3) break; }
await sleep(2500); await shot('90-arrived');
// the child at the parent's scale (its widest view, time 0): the same vesicle, microtubule and filaments as the first picture
await ev(`window.__explorer.pause(); window.__explorer.setTime(0); window.__explorer.setCamera([${(CHILD_DIR[0] * WIDE).toFixed(2)}, ${(CHILD_DIR[1] * WIDE).toFixed(2)}, ${(CHILD_DIR[2] * WIDE).toFixed(2)}], [0, 0, 0]); 1`);
await sleep(3500); await shot('91-child-wide');
console.log('done', out);
chrome.kill();
process.exit(0);
