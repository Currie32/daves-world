// Browser/Node wrapper around the Rust simulator compiled to WebAssembly
// (science/crates/engine-wasm, built by `npm run build:engine`).
//
// The module exports a plain C ABI: numbers in and out, bulk data through
// pointers into its memory. Views over that memory are recreated after every
// call because the memory can grow (which detaches old views).

const CONTROL_ERRORS = { 1: 'out of range', 2: 'not a finite number', 3: 'unknown control' };

/**
 * @param {string | ArrayBuffer | Uint8Array} source URL of engine.wasm, or its bytes
 */
export async function loadEngine(source) {
  const bytes = typeof source === 'string' ? await (await fetch(source)).arrayBuffer() : source;
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports;
  const memory = x.memory;

  // Call into the module *before* taking a view: the call may grow memory.
  const metaPtr = x.sim_metadata_ptr();
  const metaLen = x.sim_metadata_len();
  const metaBytes = new Uint8Array(memory.buffer, metaPtr, metaLen);
  const raw = JSON.parse(new TextDecoder().decode(metaBytes));
  const metadata = {
    controls: raw.controls,
    sampleFields: raw.sample_fields,
    beatFields: raw.beat_fields,
  };
  const byKey = Object.fromEntries(metadata.controls.map(c => [c.key, c]));
  const nFields = metadata.sampleFields.length;

  const index = key => {
    const c = byKey[key];
    if (!c) throw new Error(`unknown control "${key}"`);
    return c.index;
  };

  return {
    metadata,
    reset: () => x.sim_reset(),
    time: () => x.sim_time(),

    /** Advance by `seconds`; returns samples (one object per 2 ms). */
    advance(seconds) {
      // the export returns a u32; WebAssembly hands it to JS as a signed i32
      const n = x.sim_advance(seconds) >>> 0;
      if (n === 0xffffffff) {
        const kinds = { 1: 'state became non-finite', 2: 'step size underflow', 3: 'step limit reached' };
        throw new Error(`solver failed (${kinds[x.sim_error_kind()] || 'unknown'}) at t = ${x.sim_error_time()} s while advancing ${seconds} s`);
      }
      const ptr = x.sim_samples_ptr();
      const data = new Float64Array(memory.buffer, ptr, n * nFields);
      const out = new Array(n);
      for (let i = 0; i < n; i++) {
        const s = {};
        for (let f = 0; f < nFields; f++) s[metadata.sampleFields[f]] = data[i * nFields + f];
        out[i] = s;
      }
      return out;
    },

    setControl(key, value) {
      const code = x.sim_set_control(index(key), value);
      if (code !== 0) throw new Error(`${key}: ${CONTROL_ERRORS[code] || `error ${code}`}`);
      return true;
    },

    controlValue: key => x.sim_control_value(index(key)),

    /** Summary of the most recent complete heartbeat, or null before the first. */
    lastBeat() {
      if (x.sim_last_beat() !== 1) return null;
      const ptr = x.sim_beat_ptr();
      const data = new Float64Array(memory.buffer, ptr, metadata.beatFields.length);
      return Object.fromEntries(metadata.beatFields.map((f, i) => [f, data[i]]));
    },
  };
}
