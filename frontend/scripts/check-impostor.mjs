// Browser check for kit/impostor.js: 1,000 impostor spheres against 1,000 real SphereGeometry spheres at the same positions, at three
// distances (and once with fog). Saves screenshots (impostors | real, side by side; each alone) and prints how different they are.
//   node scripts/check-impostor.mjs http://127.0.0.1:5213 [--out=DIR]      (Node 22; needs Google Chrome; software rendering)
// The dev server must be running; the page is scripts/impostor-compare.html (not part of the app).
import { spawn } from 'node:child_process';
import { holdHeavyLock } from './heavy.mjs';
await holdHeavyLock(); // one heavy job at a time (scripts/heavy.mjs)
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const base = args.find(a => a.startsWith('http')) || 'http://127.0.0.1:5213';
const OUT = args.find(a => a.startsWith('--out='))?.slice(6) || join(process.cwd(), 'impostor-shots');
mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9500 + Math.floor(Math.random() * 90);
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--window-size=900,600', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'impcheck-'))}`, 'about:blank']);
const done = code => { try { chrome.kill('SIGKILL'); } catch { /* gone */ } process.exit(code); };
process.on('SIGINT', () => done(130)); process.on('SIGTERM', () => done(130));

let page;
for (let k = 0; k < 40 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
if (!page) { console.error('the browser did not start'); done(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map(), errors = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' ')); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const shot = async name => writeFileSync(join(OUT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: `${base}/scripts/impostor-compare.html` });
for (let k = 0; k < 120 && !(await ev('!!window.__ready').catch(() => false)); k++) await sleep(500);
if (!(await ev('!!window.__ready'))) { console.error('page did not become ready', errors); done(1); }
console.log('triangles', JSON.stringify(await ev('window.__cmp.triangles')));
let bad = 0;
for (const [name, dist, fog] of [['near', 9, false], ['mid', 28, false], ['far', 110, false], ['mid-fog', 28, true]]) {
  const d = await ev(`window.__cmp.diff(${dist}, ${fog})`);
  console.log(name, 'distance', dist, 'fog', fog, JSON.stringify(d));
  if (d.fracOver24 > 0.03) bad++;
  await ev(`window.__cmp.split(${dist}, ${fog})`); await sleep(200); await shot(`${name}-split`);
  await ev('window.__cmp.clear()');
  await ev(`window.__cmp.show('imp', ${dist}, ${fog})`); await sleep(200); await shot(`${name}-impostor`);
  await ev(`window.__cmp.show('real', ${dist}, ${fog})`); await sleep(200); await shot(`${name}-real`);
}
if (errors.length) { console.error('page errors:', errors.slice(0, 5)); bad++; }
console.log(bad ? 'DIFFERENT' : 'MATCH');
done(bad ? 1 : 0);
