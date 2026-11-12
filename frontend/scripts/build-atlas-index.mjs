// Writes src/knowledge/atlas-index.json from the Living Body Atlas page itself, never by hand.
// It opens public/body-atlas/index.html in headless Chrome (software rendering, never the GPU), reads the page's own
// globals BODY (the body pages) and DZ (the disease maps: nodes and the event -> body-page mapping `parts`), and writes
//   { bodyPages: { id: { name, level, kind } },
//     events: [ { dz, dzName, id, label, factor, parts: [bodyIds] } ] }
// An event links to /science#/disease/<dz>/node/<id>; a body page to /science#/part/<id>.
// Usage: npx -y node@22 scripts/build-atlas-index.mjs        (Node 22+ for the global WebSocket; needs Google Chrome)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const OUT = join(root, 'src/knowledge/atlas-index.json');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };

// a tiny static server for public/, so no dev server is needed
const server = createServer((req, res) => {
  const path = join(pub, decodeURIComponent(req.url.split('?')[0]));
  if (!path.startsWith(pub) || !existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const port = 9400 + Math.floor(Math.random() * 150);
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--window-size=1200,800', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'atlasidx-'))}`, 'about:blank'], { stdio: 'ignore' });
let status = 0;
try {
  let page;
  for (let k = 0; k < 60 && !page; k++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
  if (!page) throw new Error('Chrome did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: `${base}/body-atlas/index.html` });
  const expr = `(() => {
    if (typeof BODY === 'undefined' || typeof DZ === 'undefined') return null;
    const bodyPages = Object.fromEntries(Object.entries(BODY).map(([i, b]) => [i, { name: b.name, level: b.level, kind: b.kind }]));
    const events = Object.entries(DZ).flatMap(([dz, d]) => Object.entries(d.parts || {}).map(([e, ps]) => ({ dz, dzName: d.name, id: e, label: d.byId[e] && d.byId[e].label, factor: !!(d.byId[e] && d.byId[e].factor), parts: ps })).filter(x => x.label));
    return JSON.stringify({ bodyPages, events });
  })()`;
  let value = null;
  for (let k = 0; k < 80 && !value; k++) { await sleep(250); value = (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value; }
  if (!value) throw new Error('the atlas page never exposed BODY and DZ');
  const idx = JSON.parse(value);
  writeFileSync(OUT, JSON.stringify(idx, null, 1) + '\n');
  console.log(`atlas-index.json: ${Object.keys(idx.bodyPages).length} body pages, ${idx.events.length} events on ${new Set(idx.events.map(e => e.dz)).size} disease maps`);
  ws.close();
} catch (e) { console.error(e.message); status = 1; }
chrome.kill();
server.close();
process.exit(status);
