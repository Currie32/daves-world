// The format of a cell spec: the numbers and choices that let the cell kit place the parts of one kind of cell (the inventory is
// docs/CELL-INVENTORY.md, "What a cell spec needs"). A spec is plain data plus a few function references (the surface's signed
// distance). Nothing here draws anything; step k2 only moves the neuron's constants into a spec (kit/cells/ca1Soma.js).
//
// @typedef {Object} CellSpec
// @property {string} id                       short id, e.g. 'ca1Soma'
// @property {string} name
// @property {Object} [shape]
//   @property {(x:number,y:number,z:number)=>number} sd   signed distance of the cell surface (negative inside)
//   @property {() => Object[]} [branches]                  the cell's own branches (computed by its generator, never copied)
//   @property {Object} [branchContent]                     per branch kind: {mt:[n,n], mito, ser, sM:[min,max]}
//   @property {number} cutZ                                the cut plane is z = cutZ; everything kept lies at z <= cutZ
//   @property {{x:number,y:number,z:number}} near          work box (half widths, um) round the cell body
//   @property {Object} [body]                              sampling box of the body: {x:[min,max], y:[min,max], ...}
// @property {Object} [nucleus]                 {centre:[x,y,z], radii:[a,b,c], gap, nucleolus:{c,r}, sources}
// @property {Object<string,Object>} [organelles]   one entry per kind (ORGANELLE_KINDS), each with its counts, sizes, ranges and `sources`
//                                              (keys of knowledge/sources.json; an empty list needs `noSource`, the reason)
// @property {Object} [clearances]              exclusion distances (um), named by what they keep clear of
// @property {{key:string,name:string}[]} [streams]  the named random streams, in draw order (names unique)
// @property {Object} [look]                    colours

import SOURCES from '../../../../knowledge/sources.json';

export const ORGANELLE_KINDS = ['roughER', 'mitochondria', 'lysosomes', 'vesicles', 'smoothER', 'filaments', 'cargo', 'crowd', 'golgi'];
// keys whose lists are coordinates, directions, box edges or a pair that is not a range (may be negative, no min/max reading)
const COORD_KEYS = new Set(['c', 'centre', 'axis', 'at', 'x', 'y', 'z', 'mt']);
// keys whose numbers are sizes: must be above zero
const SIZE_KEY = /radius|radii|width|length|gap|step|size|bend/i;

const isNum = x => typeof x === 'number' && Number.isFinite(x);

// Walk the numbers of an object: finite, not negative (a size must be above zero), and a two-number list [min, max] has min <= max.
function checkNumbers(v, path, out, key = '') {
  if (isNum(v)) {
    if (v < 0) out.push(`${path}: ${v} is negative`);
    else if (v === 0 && SIZE_KEY.test(key)) out.push(`${path}: a size must be above zero`);
  } else if (Array.isArray(v)) {
    if (COORD_KEYS.has(key)) return;
    if (v.length === 2 && v.every(isNum) && v[0] > v[1]) out.push(`${path}: min ${v[0]} is above max ${v[1]}`);
    v.forEach((x, i) => { if (typeof x === 'object' || isNum(x)) checkNumbers(x, `${path}[${i}]`, out, key); });
  } else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'sources' || k === 'noSource' || typeof x === 'function') continue;
      checkNumbers(x, `${path}.${k}`, out, k);
    }
  } else if (typeof v === 'number') out.push(`${path}: ${v} is not a finite number`);
}

function checkSources(keys, path, out) {
  if (!Array.isArray(keys)) { out.push(`${path}.sources: must be a list of source keys`); return; }
  for (const k of keys) if (!Object.prototype.hasOwnProperty.call(SOURCES, k)) out.push(`${path}.sources: unknown source key '${k}'`);
}

// validateCellSpec(spec): a list of problems; empty when the spec is fine. A section may be missing (a red blood cell has no nucleus).
export function validateCellSpec(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return ['spec: not an object'];
  if (typeof spec.id !== 'string' || !spec.id) out.push('id: required (a non-empty string)');
  if (typeof spec.name !== 'string' || !spec.name) out.push('name: required (a non-empty string)');
  const sh = spec.shape;
  if (sh !== undefined) {
    if (typeof sh.sd !== 'function') out.push('shape.sd: required (the surface signed distance function)');
    if (!isNum(sh.cutZ)) out.push('shape.cutZ: required (a number)');
    if (!sh.near || !['x', 'y', 'z'].every(k => isNum(sh.near[k]) && sh.near[k] > 0)) out.push('shape.near: required, {x, y, z} above zero');
    if (sh.branches !== undefined && typeof sh.branches !== 'function') out.push('shape.branches: must be a function');
    if (sh.body !== undefined) checkNumbers(sh.body, 'shape.body', out);
    if (sh.branchContent !== undefined) checkNumbers(sh.branchContent, 'shape.branchContent', out);
  }
  const nu = spec.nucleus;
  if (nu !== undefined) {
    if (!Array.isArray(nu.centre) || nu.centre.length !== 3 || !nu.centre.every(isNum)) out.push('nucleus.centre: required, [x, y, z]');
    if (!Array.isArray(nu.radii) || nu.radii.length !== 3 || !nu.radii.every(x => isNum(x) && x > 0)) out.push('nucleus.radii: required, three sizes above zero');
    if (nu.gap !== undefined && !(isNum(nu.gap) && nu.gap > 0)) out.push('nucleus.gap: must be above zero');
    if (nu.nucleolus !== undefined && !(isNum(nu.nucleolus.r) && nu.nucleolus.r > 0)) out.push('nucleus.nucleolus.r: must be above zero');
    if (nu.sources !== undefined) checkSources(nu.sources, 'nucleus', out);
  }
  if (spec.organelles !== undefined) {
    for (const [kind, e] of Object.entries(spec.organelles)) {
      const path = `organelles.${kind}`;
      if (!ORGANELLE_KINDS.includes(kind)) { out.push(`${path}: unknown organelle kind`); continue; }
      checkNumbers(e, path, out);
      checkSources(e.sources, path, out);
      if (Array.isArray(e.sources) && e.sources.length === 0 && !(typeof e.noSource === 'string' && e.noSource)) out.push(`${path}: no sources, so it needs a noSource note`);
    }
  }
  if (spec.clearances !== undefined) checkNumbers(spec.clearances, 'clearances', out);
  if (spec.streams !== undefined) {
    const seen = new Set();
    for (const s of spec.streams) {
      if (!s || typeof s.name !== 'string' || !s.name) { out.push('streams: every stream needs a name'); continue; }
      if (seen.has(s.name)) out.push(`streams: duplicate stream name '${s.name}'`);
      seen.add(s.name);
    }
  }
  if (spec.look !== undefined && (typeof spec.look !== 'object' || spec.look === null)) out.push('look: must be an object');
  return out;
}
