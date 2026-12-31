/* global importScripts */
// Classic worker (importScripts) that runs scikit-learn through Pyodide.
// Protocol: {id, type:'init', source} -> {type:'status', status} ... {id, ok}
//           {id, type:'call', fn, payload} -> {id, ok, result | error}
const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';

let pyodide = null;
let dispatch = null;

async function init(source) {
  importScripts(`${PYODIDE_URL}pyodide.js`);
  pyodide = await self.loadPyodide({ indexURL: PYODIDE_URL });
  self.postMessage({ type: 'status', status: 'packages' });
  await pyodide.loadPackage(['numpy', 'scipy', 'scikit-learn']);
  pyodide.runPython(source);
  dispatch = pyodide.globals.get('dispatch');
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'init') {
      await init(data.source);
      self.postMessage({ id, ok: true });
    } else {
      self.postMessage({ id, ok: true, result: dispatch(data.fn, data.payload) });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  }
};
