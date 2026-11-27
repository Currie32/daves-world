// CPU-profiles one zoom in headless Chrome (software rendering): self and inclusive time per function.
// Usage (dev server running, Node 22+): node scripts/explorer-prof.mjs <baseUrl> x <targetPlace> [places to visit first, comma-separated]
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
const ev = async e => { for (let k = 0; k < 40; k++) { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r && r.result) return r.result.value; await sleep(250); } };
await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable');
await send('Page.navigate', { url: explorerUrl(base, 'brain') });
for (let k = 0; k < 120 && !(await ev('!!window.__explorer')); k++) await sleep(250);
await ev(`window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); 1`);
const metric = async () => { const m = (await send('Performance.getMetrics')).metrics; const g = k => m.find(x => x.name === k)?.value || 0; return g('JSHeapUsedSize') / 1e6; };
await sleep(3000);

const target = process.argv[4] || 'hippocampus';
for (const pre of (process.argv[5] || '').split(',').filter(Boolean)) { await ev(`window.__explorer.goTo('${pre}', { instant: true })`); await sleep(4000); }
await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start');
await ev(`window.__explorer.goTo('${target}')`);
for (let k = 0; k < 400; k++) { await sleep(150); if (!(await ev('window.__explorer.isTransitioning()')) && !/flight|transition|fades/.test((await ev('window.__explorer.info().why')) || '')) break; }
const { profile } = await send('Profiler.stop');
const byId = new Map(profile.nodes.map(n => [n.id, n])); const self = new Map();
const dt = profile.timeDeltas; profile.samples.forEach((s, i) => { const n = byId.get(s); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
// also inclusive time for a few key names
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
const incl = new Map(); profile.samples.forEach((s, i) => { const seen = new Set(); for (let n = s; n; n = parent.get(n)) { const cf = byId.get(n).callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}`; if (seen.has(k)) continue; seen.add(k); incl.set(k, (incl.get(k) || 0) + (dt[i] || 0) / 1000); } });
console.log('--- self time (ms)'); [...self].sort((a, b) => b[1] - a[1]).slice(0, 18).forEach(([k, v]) => console.log(String(Math.round(v)).padStart(7), k));
console.log('--- inclusive (ms)'); [...incl].filter(([k]) => /build|getInstance|compile|render|upload|texImage|initTexture|setProgram|getProgram|Section|Organ|paint|enter|loop/i.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, v]) => console.log(String(Math.round(v)).padStart(7), k));
chrome.kill(); process.exit(0);
