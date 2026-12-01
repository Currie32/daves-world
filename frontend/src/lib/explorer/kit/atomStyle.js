// How atoms are coloured and shaded, shared by the DNA level and the nucleosome level, so that the same DNA looks the same in both (pure maths).
//  - COLORS: the DNA's colours: two shades of terracotta for the backbones (sugar paler, phosphate deeper) and one hue per base. Rich but not
//    neon; matte (the levels draw them with a rough, non-glossy material).
//  - shade(): a colour times a factor for the element (a slight tint) and for ambient occlusion baked at bake time.
//  - occlusion(): a sky of 40 rays from just outside each atom against its neighbours (contact darkening where atoms touch, as in published
//    space-filling renderings). Units: whatever the positions are in (the levels use 0.1 nm).
export const DNA_COLORS = {
  sugar1: 0xb88a55, phosphate1: 0x9c4a26, sugar2: 0xa8765f, phosphate2: 0x7d3830,
  A: 0x4a79b3, T: 0xc19a48, G: 0x4a9560, C: 0xb55878,
  hbond: 0xf1ece4, water: 0xa9bfd0, ion: 0x8f78b4,
};
// the histones' hues (shared by the nucleosome level and the chromatin level, whose nucleosomes blend these towards the nucleus' chromatin tone)
export const HISTONE_COLORS = { H3: 0x8a6aa6, H4: 0x3f9a9a, H2A: 0x9aa845, H2B: 0xd0705a, H1: 0xaab6c8 };
// element shading within a part (a factor on the part's colour)
export const ELEM = { C: [1, 1, 1], N: [0.9, 0.95, 1.1], O: [1.1, 0.92, 0.9], P: [1.08, 1.04, 0.82] };
export const toRgb = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
export const ROUGHNESS = 0.88;   // matte

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const FIB = Array.from({ length: 40 }, (_, i) => { const z = 1 - (2 * (i + 0.5)) / 40, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), z]; });
// the share of a sky of 40 rays (from just outside the atom) that hit a neighbouring atom within `reach`; nearer hits count more. `skip(i, j)` may exclude pairs.
export function occlusion(pos, rad, { reach = 9, skip = null } = {}) {
  const CS = Math.max(15, reach + 6), key = (x, y, z) => x + ',' + y + ',' + z, cell = new Map();
  pos.forEach((p, i) => { const k = key(Math.floor(p[0] / CS), Math.floor(p[1] / CS), Math.floor(p[2] / CS)); (cell.get(k) || cell.set(k, []).get(k)).push(i); });
  return pos.map((p, i) => {
    const near = [], cx = Math.floor(p[0] / CS), cy = Math.floor(p[1] / CS), cz = Math.floor(p[2] / CS);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const j of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) if (j !== i && !(skip && skip(i, j))) near.push(j);
    let occ = 0;
    for (const d of FIB) {
      const o = add(p, scl(d, rad[i]));
      let hit = 0;
      for (const j of near) {
        const oc = sub(o, pos[j]), b = dot(oc, d), c = dot(oc, oc) - rad[j] * rad[j], disc = b * b - c;
        if (disc <= 0) continue;
        const t = -b - Math.sqrt(disc);
        if (t > 0 && t < reach) hit = Math.max(hit, 1 - t / reach);
      }
      occ += hit;
    }
    return occ / FIB.length;
  });
}
// a baked colour: base colour x element tint x occlusion (strong: crevices go dark, as in a published space-filling picture)
export function shade(baseHex, el, occ) {
  const e = ELEM[el] || ELEM.C, c = toRgb(baseHex), o = Math.min(1, occ * 1.45), sh = 1.02 * (0.24 + 0.76 * Math.pow(1 - o, 1.35));
  const g = (c[0] + c[1] + c[2]) / 3;
  return c.map((v, k) => Math.min(1.2, (g + (v - g) * 1.18) * e[k] * sh));   // a touch more saturated, so the shaded atoms stay rich
}
