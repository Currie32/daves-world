// The inside of a cell, built from its spec and layout: everything from the plasma-membrane lining inward (nucleus, rough and smooth ER,
// Golgi, mitochondria, lysosomes, microtubules, neurofilaments, cargo, crowd and grain). Moved unchanged from places/neuronCell.js (k4):
// the modules run in the section order they had, and `rngB` (the spec's `build` stream) is created once and handed through them, so every
// draw stays where it was. `-build2`, `-golgi` and `-grain` are created inside their own sections.
//
//   buildCell(spec, layout, cell, ctx) -> { within, parts, rims, placeCargo }
//
// ctx is what the place owns and lends: `COL` (colours), `REF` (label rings), `PINS`, `cutPlane`, `GRAIN` (grain colour), `cargoPose`,
// `mitoModels`, `lineSet` and `nearSeg` (the cut-line builders), `priorParts` (the parts the place registered before the inside; the
// crowd keeps clear of pinned label targets on them) and `mat`/`BIG` (from build/util.js).
// `within` is the group of inside objects; `parts` is a list of { id, name, objects, extra } with no text (the place adds the words).
import * as THREE from 'three';
import { makeNoise3 } from '../noise.js';
import { createRng } from '../../rng.js';
import { makeScratch, mat, BIG } from './build/util.js';
import { buildNucleus } from './build/nucleus.js';
import { buildRoughER } from './build/roughER.js';
import { buildSmoothER } from './build/smoothER.js';
import { buildGolgi } from './build/golgi.js';
import { buildMitochondria } from './build/mitochondria.js';
import { buildLysosomes } from './build/lysosomes.js';
import { buildFilaments } from './build/filaments.js';
import { buildCargo } from './build/cargo.js';
import { buildCrowd } from './build/crowd.js';

export function buildCell(spec, layout, cell, ctx) {
  const SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const within = new THREE.Group();
  const prior = ctx.priorParts || [], parts = [...prior];
  const mk = (id, name, objects, extra = {}) => { parts.push({ id, name, objects, extra }); };
  const out = { within, parts, mk, noise: makeNoise3(SN.surface), rngB: createRng(SN.build), u: makeScratch() };
  const c = { mat, BIG, ...ctx };
  const { envRim } = buildNucleus(out, layout, spec, cell, c);
  buildRoughER(out, layout, spec, cell, c);
  buildSmoothER(out, layout, spec, cell, c);
  buildGolgi(out, layout, spec, cell, c);
  const { mitoRim } = buildMitochondria(out, layout, spec, cell, c);
  buildLysosomes(out, layout, spec, cell, c);
  buildFilaments(out, layout, spec, cell, c);
  const { placeCargo } = buildCargo(out, layout, spec, cell, c);
  buildCrowd(out, layout, spec, cell, c);
  return { within, parts: parts.slice(prior.length), rims: { envRim, mitoRim }, placeCargo };
}
