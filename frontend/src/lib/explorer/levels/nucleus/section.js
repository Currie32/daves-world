// The cut face of the nucleus as one thin section: a 2D map of the chromatin density on the plane the parent cuts by (z = 0 in the parent's frame),
// baked at 11.7 nm per pixel so that the packed layer under the envelope (about 0.15 µm thick) and the clumps round the nucleolus are crisp.
// The level's shader draws the picture from it (dark irregular clumps of packed chromatin, a fine grain of open chromatin, pale channels between).
//
// Channels (RGBA8): red = density, healthy; green = density, Alzheimer's; blue = how much of a pore's exclusion zone is here (0..255);
// alpha = 255 inside the nucleus (inside the inner membrane), 0 outside.
//
// Exclusion: packed chromatin is kept out of the zone under each pore (Krull et al. 2010: the protein Tpr, a part of the nuclear basket, is needed
// for zones free of heterochromatin at the pores). Here that is a cylinder of 85 nm radius reaching 220 nm in from the pore's centre (drawn: the
// radius and the reach are our own figures); the density in the zone is multiplied by (1 - exclusion) in both channels.
import { chromatinDensity, nucDist, NUC, GAP } from '../../kit/nucleus.js';
import { EXCLUDE } from './pores.js';

export const SECTION_SIZE = 1024;
export const SECTION_HALF = 6.0;                 // µm either side of the nucleus centre (the same cube as the volume)
export const SECTION_Z = -0.01;                  // µm behind the cut plane (parent's frame)

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 6 bits of a 0..1 value in a byte (the picture is smooth, and fewer levels compress much better)
const q6 = v => Math.min(252, Math.round(v * 63) * 4);

// exclusion (0..1) at a point of the plane, from the pores [{ p, n }] (µm, the parent's frame; p half way between the membranes, n outwards)
export function exclusionAt(x, y, z, pores) {
  let e = 0;
  const R = EXCLUDE.radius / 100, L = EXCLUDE.length / 100;
  for (const q of pores) {
    if (Math.abs(q.p[2] - z) > L + R + 0.02) continue;
    // distance to the segment from p to p - n L
    const ax = q.p[0], ay = q.p[1], az = q.p[2], bx = -q.n[0] * L, by = -q.n[1] * L, bz = -q.n[2] * L;
    const px = x - ax, py = y - ay, pz = z - az, t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (L * L)));
    const d = Math.hypot(px - bx * t, py - by * t, pz - bz * t);
    e = Math.max(e, 1 - smooth(R * 0.8, R * 1.15, d));
  }
  return e;
}

// inner: the cut line of the inner membrane at the plane, as segments [x1, y1, x2, y2, ...] in the level's units (origin at the nucleus centre,
// 1 unit = 10 nm): the alpha channel is filled exactly inside that line (scanline fill), so the section ends where the membrane is
// pores: the healthy list [{ p, n }] of the parent's pores
export function bakeSection(pores, inner, n = SECTION_SIZE) {
  const data = new Uint8Array(n * n * 4), near = pores.filter(q => Math.abs(q.p[2] - SECTION_Z) < 0.4), half = SECTION_HALF * 100;
  for (let j = 0; j < n; j++) {
    const yu = ((j + 0.5) / n * 2 - 1) * half, xs = [];
    for (let k = 0; k < inner.length; k += 4) {
      const y1 = inner[k + 1], y2 = inner[k + 3];
      if ((y1 <= yu) === (y2 <= yu)) continue;
      xs.push(inner[k] + (inner[k + 2] - inner[k]) * (yu - y1) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i < n; i++) {
      const xu = ((i + 0.5) / n * 2 - 1) * half, o = (j * n + i) * 4;
      let inside = false; for (let k = 0; k + 1 < xs.length; k += 2) if (xu >= xs[k] && xu < xs[k + 1]) { inside = true; break; }
      const x = NUC.c[0] + xu / 100, y = NUC.c[1] + yu / 100, z = SECTION_Z;
      if (!inside && nucDist(x, y, z) > -(GAP - 0.05)) continue;   // (a margin of pixels round the section carries the density too, so that the edge does not blend to nothing)
      const p = [x, y, z], e = near.length ? exclusionAt(x, y, z, near) : 0, k = 1 - e;
      data[o] = q6(chromatinDensity(p) * k); data[o + 1] = q6(chromatinDensity(p, { relax: 1 }) * k); data[o + 2] = q6(e); data[o + 3] = inside ? 255 : 0;
    }
  }
  return { width: n, height: n, data };
}
