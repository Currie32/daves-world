// Walks the explorer levels in headless Chrome (software rendering) and reports heap, GPU objects, cached scenes and freezes.
// Usage (dev server running, Node 22+): node scripts/explorer-mem.mjs [baseUrl] [comma-separated route]
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
import { explorerUrl } from './explorer-url.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const base = process.argv[2] || 'http://127.0.0.1:5173';
const route = (process.argv[3] || 'brain,hippocampus,neurons,neuron,neuronCell,neuron,dendrite,synapse,actionPotential,synapse,membrane,ampa,membrane,synapse,dendrite,neuron,neurons,hippocampus,brain').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// every browser this script starts is killed when the script ends, however it ends (a crash used to leave software-rendering
// browsers running for hours)
const browsers = new Set();
const killAll = () => { for (const c of browsers) { try { c.kill('SIGKILL'); } catch { /* gone */ } } };
process.on('exit', killAll);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killAll(); process.exit(130); });
process.on('uncaughtException', e => { console.error(e); killAll(); process.exit(1); });
process.on('unhandledRejection', e => { console.error(e); killAll(); process.exit(1); });
const port = 9300 + Math.floor(Math.random() * 200);
const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--window-size=1440,900', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bxmem-'))}`, 'about:blank']); browsers.add(chrome);
let page; for (let k = 0; k < 40 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { for (let k = 0; k < 400; k++) { const r = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.result) return r.result.value; await sleep(250); } };
await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable');
await send('Page.navigate', { url: explorerUrl(base, 'brain') });
for (let k = 0; k < 120 && !(await ev('!!window.__explorer')); k++) await sleep(250);
await ev(`window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); 1`);
const metric = async () => { const m = (await send('Performance.getMetrics')).metrics; const g = k => m.find(x => x.name === k)?.value || 0; return g('JSHeapUsedSize') / 1e6; };
await sleep(3000);
console.log('level'.padEnd(16), 'heapMB  geoms  texs  scenes  longest-freeze-ms  freeze-total-ms');
for (const pid of route) {
  await ev('window.__lt.length = 0; 1');
  await ev(`window.__explorer.goTo('${pid}')`);
  for (let k = 0; k < 200; k++) { await sleep(150); if (!(await ev('window.__explorer.isTransitioning()')) && !/flight|transition|fades/.test((await ev('window.__explorer.info().why')) || '')) break; }
  await sleep(800);
  await ev('window.gc && window.gc(); 1');
  const heap = await metric(), info = await ev('window.__explorer.info()'), lt = await ev('window.__lt.slice()');
  console.log(pid.padEnd(16), heap.toFixed(0).padStart(6), String(info.geometries).padStart(6), String(info.textures).padStart(5), String(info.scenes).padStart(7), String(Math.round(Math.max(0, ...lt))).padStart(18), String(Math.round(lt.reduce((a, b) => a + b, 0))).padStart(16));
}
chrome.kill(); process.exit(0);
