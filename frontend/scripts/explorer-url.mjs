// One place that builds the explorer URLs the check scripts open, and the one place that reads --detail=low|full.
// ?detail=low gives the software budget of engine/detail.js (400 k triangles) so SwiftShader can draw; it is for checks only.
// Default is low; `--detail=full` turns it off. Importing this module removes the flag from process.argv (so positional
// arguments of the scripts are unchanged) and prints one line saying which budget the run uses.
const flag = process.argv.find(a => a.startsWith('--detail='));
if (flag) process.argv.splice(process.argv.indexOf(flag), 1);
export const detailMode = flag ? flag.split('=')[1] : 'low';
if (detailMode !== 'low' && detailMode !== 'full') throw new Error(`--detail must be low or full, not ${detailMode}`);
if (!process.env.EXPLORER_URL_QUIET) console.log(detailMode === 'low' ? 'detail: low (software budget 400k triangles)' : 'detail: full');

// explorerUrl('http://127.0.0.1:5229', 'brain', { nav: 'x' }) -> http://127.0.0.1:5229/science/explore?detail=low&nav=x#brain
export function explorerUrl(base, hash = '', query = {}) {
  const q = new URLSearchParams();
  if (detailMode === 'low') q.set('detail', 'low');
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  const qs = q.toString();
  return `${base}/science/explore${qs ? `?${qs}` : ''}${hash ? `#${hash}` : ''}`;
}
