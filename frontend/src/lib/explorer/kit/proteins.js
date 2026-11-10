// Protein shapes, described in words and built from simple solids.
// Every builder returns ONE merged geometry in local units with y pointing out of the
// membrane (towards the cleft), origin on the membrane. Instanced by the places.
// Sizes: synapse scene units are about 150 nm, and proteins are drawn up to about 2x real size.
import * as THREE from 'three';
import { at, mergeGeos, tubeGeometry } from './tube.js';

const cap = (r, len, seg = 5, rad = 8) => new THREE.CapsuleGeometry(r, len, seg, rad);
const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);

// AMPA receptor: a tetramer. Four helix bundles cross the membrane, four ligand-binding
// domains sit above them (a dimer of dimers) and two amino-terminal domains cap the top.
export function ampaGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    parts.push(at(cap(0.026, 0.13), Math.cos(a) * 0.04, -0.03, Math.sin(a) * 0.04));
    parts.push(at(sph(0.047), Math.cos(a) * 0.06, 0.1, Math.sin(a) * 0.06, 0, 0, 0, 1, 0.85, 1));
    parts.push(at(cap(0.011, 0.07, 3, 6), Math.cos(a) * 0.05, -0.14, Math.sin(a) * 0.05)); // C-terminal tails
  }
  for (const s of [-1, 1]) parts.push(at(sph(0.058), s * 0.058, 0.185, 0, 0, 0, 0, 1, 0.8, 0.95));
  return mergeGeos(parts);
}

// NMDA receptor: also a tetramer (two GluN1 + two GluN2), with larger amino-terminal domains
export function nmdaGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    parts.push(at(cap(0.028, 0.13), Math.cos(a) * 0.042, -0.03, Math.sin(a) * 0.042));
    parts.push(at(sph(0.05), Math.cos(a) * 0.065, 0.1, Math.sin(a) * 0.065, 0, 0, 0, 1, 0.85, 1));
    parts.push(at(cap(0.012, 0.09, 3, 6), Math.cos(a) * 0.05, -0.15, Math.sin(a) * 0.05));
  }
  for (const s of [-1, 1]) parts.push(at(sph(0.064), s * 0.07, 0.19, 0, 0, 0, 0, 1, 0.9, 1));
  return mergeGeos(parts);
}

// Voltage-gated calcium channel: a barrel through the membrane with a collar.
// Built for a membrane that faces down (the presynaptic active zone); the place flips it.
export function vgccGeometry() {
  const parts = [at(new THREE.CylinderGeometry(0.048, 0.056, 0.17, 14, 1, true), 0, -0.0, 0)];
  parts.push(at(new THREE.TorusGeometry(0.064, 0.02, 8, 16), 0, 0.075, 0, Math.PI / 2));
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3;
    parts.push(at(sph(0.026, 8, 6), Math.cos(a) * 0.05, 0.1, Math.sin(a) * 0.05));
  }
  return mergeGeos(parts);
}
// the little gate that closes the pore
export function gateGeometry() {
  return new THREE.CylinderGeometry(0.04, 0.04, 0.016, 12);
}

// EAAT glutamate transporter: a trimer, a bowl open to the cleft
export function eaatGeometry() {
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3;
    parts.push(at(cap(0.04, 0.14, 4, 8), Math.cos(a) * 0.045, 0.02, Math.sin(a) * 0.045, 0.12 * Math.sin(a), 0, -0.12 * Math.cos(a)));
  }
  parts.push(at(new THREE.TorusGeometry(0.052, 0.014, 6, 12), 0, 0.11, 0, Math.PI / 2));
  return mergeGeos(parts);
}

// SNARE complex: three intertwined helices linking a vesicle to the membrane
export function snareGeometry(height = 0.1) {
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, a = k * Math.PI * 2 / 3 + u * 6.5;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.016, u * height, Math.sin(a) * 0.016));
    }
    parts.push(tubeGeometry(pts, 0.0085, 5, false));
  }
  return mergeGeos(parts);
}

// positions (in the holoenzyme's own frame) of the 12 kinase domains and the hub of CaMKII:
// two stacked rings of six
export function camkiiLayout() {
  const out = [];
  for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3 + r * 0.5;
    out.push([Math.cos(a) * 0.115, (r - 0.5) * 0.09, Math.sin(a) * 0.115]);
  }
  return out;
}
