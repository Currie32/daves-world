// The overlay drawn over the 3D view: the tooltip, the glowing markers and "zoom into ..." buttons where child places sit, the step
// labels with their leader lines and rings, live marks and region labels, laid out together without overlaps. Shares its state
// through the engine context `c` (see ../engine.js).
import * as THREE from 'three';
import * as LB from '../labels.js';
import { pinFor } from '../pins.js';
import { V3 } from './util.js';

export function createOverlay(c) {
  const { container, canvas, camera, controls } = c;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
  container.appendChild(overlay);
  const tip = document.createElement('div');
  tip.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;padding:3px 9px;border-radius:6px;background:rgba(26,26,26,0.88);color:#fff;font:500 12px/1.4 var(--font-body,sans-serif);white-space:nowrap;opacity:0;transition:opacity 0.1s;z-index:5;';
  overlay.appendChild(tip);

  const guided = () => !!(c.focus && c.touring());   // a tour is showing a step
  function updateMarkers(inst, cam) {
    const dist = cam.position.distanceTo(controls.target);
    for (const m of inst.markers) {
      const r = m.child.anchor.radius;
      let s0 = Math.max(r * 3.4, dist * 0.06);
      if (m.child.anchor.zoomK) s0 = Math.max(Math.min(s0, dist * 0.1), dist * 0.06);   // a child as big as this place's whole view: a small glow on its middle, not a haze over everything
      const s = s0 * (1 + 0.08 * Math.sin(performance.now() / 420));
      m.sprite.scale.set(s, s, 1);
      m.sprite.material.opacity = Math.min(0.95, Math.max(0.22, dist / (r * 14))) * (guided() ? 0.25 : 1);   // while a step is being shown the glow must not hide what it explains
    }
  }
  const labelEls = new Map();
  function updateLabels(show) {
    const inst = c.mainInstance();
    for (const m of inst.markers) {
      let el = labelEls.get(m.child.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.textContent = `${m.child.name} ›`;
        el.setAttribute('aria-label', `Zoom into ${m.child.name}`);
        el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;border:1px solid rgba(192,98,47,0.55);background:rgba(255,255,255,0.88);color:#7a3410;font:600 12px/1.2 var(--font-body,sans-serif);padding:4px 10px;border-radius:999px;box-shadow:0 1px 6px rgba(0,0,0,0.12);white-space:nowrap;';
        el.addEventListener('click', ev => { ev.stopPropagation(); c.goTo(m.child.id); });
        overlay.appendChild(el);
        labelEls.set(m.child.id, el);
      }
      m.el = el;
    }
    const placed = [];   // marker labels that would overlap are stacked downwards
    for (const [cid, el] of labelEls) {
      const mk = inst.markers.find(m => m.child.id === cid);
      if (!mk || !show || c.approachedId === cid) { el.style.opacity = 0; el.style.pointerEvents = 'none'; continue; }   // the free camera's chip takes over the child it is approaching
      const v = mk.sprite.position.clone().project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02;
      const x = (v.x * 0.5 + 0.5) * c.size.w;
      let y = (-v.y * 0.5 + 0.5) * c.size.h;
      const w = el.offsetWidth || 120, h = el.offsetHeight || 24;
      for (let k = 0; k < 6 && placed.some(r => x + 14 < r.x + r.w && x + 14 + w > r.x && y - 12 < r.y + r.h && y - 12 + h > r.y); k++) y += h + 4;
      if (vis) placed.push({ x: x + 14, y: y - 12, w, h });
      el.style.transform = `translate(${x + 14}px, ${y - 12}px)`;
      el.style.opacity = vis ? (guided() ? 0.4 : 1) : 0;
      el.style.pointerEvents = vis ? 'auto' : 'none';
    }
  }


  // ---------- overlay text: step labels, live marks and region labels, laid out together ----------
  // Rules, enforced every frame and checked by labelReport():
  //  1. a label's ring sits on geometry that is actually drawn and visible from the camera (raycast);
  //  2. no two text boxes overlap, and none covers the page's own bars, another label's target, or a live
  //     mark's subject;
  //  3. every box stays inside the 3D view.
  // Step labels are placed first, then live marks, then region labels (which are dropped if there is no room).
  const stepLabelSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  stepLabelSvg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
  overlay.appendChild(stepLabelSvg);
  let stepLabels = [], stepLabelKey = null, layoutReport = [];
  const _lp = new THREE.Vector3(), _rp = new THREE.Vector3();
  const LABEL_CSS = 'position:absolute;left:0;top:0;background:rgba(255,255,255,0.94);border:1px solid rgba(0,0,0,0.12);color:#2a2320;font:600 13px/1.25 var(--font-body,sans-serif);padding:4px 9px;border-radius:7px;box-shadow:0 1px 6px rgba(0,0,0,0.14);white-space:pre;opacity:0;';   // no fade: a leader must never show without its box
  function clearStepLabels() { for (const l of stepLabels) { l.el.remove(); l.line.remove(); l.ring.remove(); } stepLabels = []; }
  const anchorWorld = LB.anchorWorld;
  // screen rectangles of the page's own controls that sit over the 3D view
  function uiRects() {
    const cr = canvas.getBoundingClientRect(), out = [];
    const root = container.closest('.bx-root') || document;
    for (const el of root.querySelectorAll('.bx-crumbs, .bx-navbtns, .bx-layers, .bx-scale, .bx-tourbar, .bx-card.bx-sidehead, [data-bx="edge-up"]')) {
      if (el.dataset.bx === 'edge-up' && el.style.opacity !== '1') continue;   // the edge button counts only while shown
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      out.push({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height, kind: 'ui' });
    }
    return out;
  }
  const hit = (a, b, pad = 4) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  // does the line segment [x1, y1, x2, y2] cross the rectangle?
  function segHitsRect(s, r, pad = 2) {
    const [x1, y1, x2, y2] = s, dx = x2 - x1, dy = y2 - y1;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, x1 - (r.x - pad)], [dx, r.x + r.w + pad - x1], [-dy, y1 - (r.y - pad)], [dy, r.y + r.h + pad - y1]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  const toScreen = (w, vw) => { _rp.copy(w).project(camera); return { x: (_rp.x * 0.5 + 0.5) * vw, y: (-_rp.y * 0.5 + 0.5) * c.size.h, front: _rp.z < 1 }; };
  // place a w x h box near (ax, ay): try offsets in order of preference, return the first free spot (used by live marks)
  function placeBox(ax, ay, w, h, prefs, taken, vw, dists = [56, 90, 135, 190], ok = null) {
    for (const d of dists) for (const [sx, sy] of prefs) {
      const cx = ax + sx * d, cy = ay + sy * d * 0.75;
      const box = { x: sx > 0 ? cx : sx < 0 ? cx - w : cx - w / 2, y: sy > 0 ? cy : sy < 0 ? cy - h : cy - h / 2, w, h };
      if (box.x < 6 || box.y < 6 || box.x + w > vw - 6 || box.y + h > c.size.h - 6) continue;
      if (taken.some(t => hit(box, t))) continue;
      if (ok && !ok(box)) continue;
      return box;
    }
    return null;
  }
  const PREFS = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]];
  // ---- step labels live in columns along the left and right edges of the view (margin EDGE), each on the side nearer its
  // target; a box that cannot go in a column takes the next free slot along the top or bottom edge, never the middle of the scene ----
  const EDGE = 16, SLOT_GAP = 6;
  // a target's ring is a 28 px circle: a box need only keep 2 px clear of it; anything else keeps SLOT_GAP clear
  const freeAt = (box, taken) => !taken.some(t => t.kind === 'target' ? hit(box, { x: t.x + 2, y: t.y + 2, w: 28, h: 28 }, 2) : hit(box, t, SLOT_GAP));
  function slotInColumn(x, w, h, idealY, taken, vh, ok) {
    const lo = EDGE, hi = vh - EDGE - h; if (hi < lo) return null;
    const cands = [idealY, lo, hi];
    for (const t of taken) if (t.x < x + w + SLOT_GAP && t.x + t.w + SLOT_GAP > x) cands.push(t.y + t.h + SLOT_GAP + 1, t.y - h - SLOT_GAP - 1);
    cands.sort((a, b) => Math.abs(a - idealY) - Math.abs(b - idealY));
    for (const cand of cands) { const y = Math.min(hi, Math.max(lo, cand)), box = { x, y, w, h }; if (freeAt(box, taken) && (!ok || ok(box))) return box; }
    return null;
  }
  function slotInRow(y, w, h, idealX, taken, vw, ok) {
    const lo = EDGE, hi = vw - EDGE - w; if (hi < lo) return null;
    const cands = [idealX, lo, hi];
    for (const t of taken) if (t.y < y + h + SLOT_GAP && t.y + t.h + SLOT_GAP > y) cands.push(t.x + t.w + SLOT_GAP + 1, t.x - w - SLOT_GAP - 1);
    cands.sort((a, b) => Math.abs(a - idealX) - Math.abs(b - idealX));
    for (const cand of cands) { const x = Math.min(hi, Math.max(lo, cand)), box = { x, y, w, h }; if (freeAt(box, taken) && (!ok || ok(box))) return box; }
    return null;
  }
  // lay out the step labels whose targets are placed: top to bottom by target height (so leaders do not cross), each keeping its
  // previous slot when that slot is still free
  function layoutColumns(items, taken, vw, vh) {
    const okFor = l => { if (!l.L.above) return null; const ap = toScreen(V3(l.L.above), vw); return b => b.y + b.h < ap.y - 4; };
    // what a label's box must keep clear of: everything placed so far, and every other label's target; its own ring only needs its own small circle kept clear
    const clear = (l, box) => freeAt(box, taken.filter(t => t.owner !== l)) && !hit(box, { x: l.sx - 14, y: l.sy - 14, w: 28, h: 28 }, 2);
    const put = (l, box) => { l.box = box; if (box) { l.prev = { x: box.x, y: box.y }; taken.push({ ...box, kind: 'label' }); } };
    for (const l of items) l.box = null;
    // pass 1: every label whose previous slot is still free keeps it, so a label that has to move never pushes a still one around
    const rest = [];
    for (const l of [...items].sort((a, b) => a.sy - b.sy)) {
      const w = l.el.offsetWidth, h = l.el.offsetHeight, okFn = okFor(l);
      const b = l.prev ? { x: l.prev.x, y: l.prev.y, w, h } : null;
      if (b && b.x >= EDGE - 1 && b.y >= EDGE - 1 && b.x + w <= vw - EDGE + 1 && b.y + h <= vh - EDGE + 1 && clear(l, b) && (!okFn || okFn(b))) put(l, b); else rest.push(l);
    }
    // pass 2: the others, top to bottom by target height (so leaders do not cross), in the edge column nearer the target, else along the top or bottom edge
    for (const l of rest) {
      const w = l.el.offsetWidth, h = l.el.offsetHeight, okFn = okFor(l), ok = b => clear(l, b) && (!okFn || okFn(b));
      let box = null;
      const left = l.sx < vw / 2;
      for (const side of left ? [0, 1] : [1, 0]) if (!box) box = slotInColumn(side ? vw - EDGE - w : EDGE, w, h, l.sy - h / 2, taken.filter(t => t.owner !== l), vh, ok);
      const rowsFirst = l.sy < vh / 2 ? [EDGE, vh - EDGE - h] : [vh - EDGE - h, EDGE];
      for (const y of rowsFirst) if (!box) box = slotInRow(y, w, h, l.sx - w / 2, taken.filter(t => t.owner !== l), vw, ok);
      // last resort: beside its own ring, still as close to the edge as the ring allows (a target that sits right on an edge column)
      if (!box) for (const x of left ? [Math.max(EDGE, l.sx + 20), vw - EDGE - w] : [Math.min(vw - EDGE - w, l.sx - 20 - w), EDGE]) if (!box && x >= EDGE && x + w <= vw - EDGE) box = slotInColumn(x, w, h, l.sy - h / 2, taken.filter(t => t.owner !== l), vh, ok);
      put(l, box);
    }
  }
  let laidKey = null, laidCam = null, laidOk = null, laidSize = '', laidUi = '';
  function layoutOverlays(show, showLabels = show) {
    const hasTl = c.touring();   // explore mode has no steps: only the place's own labels (place.labels) show
    const key = showLabels && hasTl ? `${c.current.id}:${c.timeline.state().stepIndex}:${c.layer}` : showLabels && c.place().labels ? `${c.current.id}:place:${c.layer}` : null;
    if (key !== stepLabelKey) {
      clearStepLabels(); stepLabelKey = key; laidKey = null;
      if (key) {
        const list = hasTl ? c.place().timeline.steps[c.timeline.state().stepIndex].labels : c.place().labels, inst = c.mainInstance();
        const pinKey = hasTl ? c.place().timeline.steps[c.timeline.state().stepIndex].id : 'place';
        (list || []).forEach((L, idx) => {
          if (L.layer && L.layer !== (c.variants()[0][0] === 'h' ? 'healthy' : 'alzheimers')) return;   // a label for one layer only
          const part = L.part ? inst.parts.get(L.part) : null; if (L.part && !part) return;
          // a pin (pins/<place>.json, made by npm run labels:pins) is an exact target on the healthy scene; without one the label searches
          const pa = part && !L.at && c.variants()[0][0] === 'h' && pinFor(c.current.id, `${pinKey}/${idx}`, part), pinned = pa ? LB.pinAnchor(part, pa) : null;
          const el = document.createElement('div'); el.textContent = L.text || part.name; el.style.cssText = LABEL_CSS; overlay.appendChild(el);
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          line.setAttribute('stroke', 'rgba(40,30,25,0.7)'); line.setAttribute('stroke-width', '1.3'); stepLabelSvg.appendChild(line);
          const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          ring.setAttribute('fill', L.note ? '#c0622f' : 'none'); ring.setAttribute('stroke', '#c0622f'); ring.setAttribute('stroke-width', '2.2'); stepLabelSvg.appendChild(ring);
          stepLabels.push({ L, part, el, line, ring, a: pinned, pinned: !!pinned, pinOk: false, checked: 0, prev: null, box: null });
        });
      }
    }
    const vw = c.variants()[0][2] * c.size.w, now = performance.now();
    const report = [];
    const taken = show ? uiRects() : [];
    report.push(...taken.map(t => ({ kind: 'ui', box: t })));
    // while the guide flies the camera the labels wait; they are placed once, when it has settled. In free flying a place's own labels
    // (no timeline) also wait until the camera has been still for 300 ms and are hidden while it moves; a step's labels do not
    const settled = showLabels && !c.fly && (hasTl || !c.freeNav || c.controls.stillMs() >= 300);
    // 1. resolve every step label's target first, so boxes can keep clear of all of them
    const targets = [], used = new Map();
    for (const l of stepLabels) {   // copies already ringed, so a second label of the same part rings another copy
      if (l.a && l.a.i >= 0) { if (!used.has(l.part)) used.set(l.part, new Set()); used.get(l.part).add(l.a.i); }
    }
    for (const l of stepLabels) {
      l.ok = false;
      if (!settled) continue;
      if (l.L.at) {
        // a fixed point: snap it onto whatever surface is drawn there (the named part, if one is given)
        _lp.set(...l.L.at);
        const r = LB.firstHit(c.lctx(), _lp);
        if (r && (!l.part || l.part.objects.some(q => { let x = r.h.object; while (x) { if (x === q) return true; x = x.parent; } return false; }))) { l.world = r.h.point.clone(); l.ok = true; }
      } else if (l.pinned) {
        // a pinned label rings exactly its pin; when the pin is hidden or out of view at this moment the label hides (checked every 0.4 s)
        if (!l.checked || now - l.checked > 400) { l.pinOk = LB.anchorStillGood(c.lctx(), l); l.checked = now; }
        if (l.pinOk && anchorWorld(l.a, _lp)) { l.world = _lp.clone(); l.ok = true; }
      } else {
        // keep ringing the same copy while it stays a good target; look for another only when it is not (checked every 0.4 s)
        if (!l.a || now - l.checked > 400) {
          if (!l.a || !LB.anchorStillGood(c.lctx(), l)) {
            if (l.a && l.a.i >= 0 && used.get(l.part)) used.get(l.part).delete(l.a.i);
            const ex = used.get(l.part);
            l.a = LB.pickAnchor(c.lctx(), l.part, l.L, ex);
            if (l.a && l.a.i >= 0) { if (!used.has(l.part)) used.set(l.part, new Set()); used.get(l.part).add(l.a.i); }
          }
          l.checked = now;
        }
        if (l.a && anchorWorld(l.a, _lp)) { l.world = _lp.clone(); l.ok = true; }
      }
      if (l.ok) { const sp = toScreen(l.world, vw); l.sx = sp.x; l.sy = sp.y; l.ok = sp.front && sp.x > 4 && sp.x < vw - 4 && sp.y > 4 && sp.y < c.size.h - 4; }
      if (l.ok) targets.push({ x: l.sx - 16, y: l.sy - 16, w: 32, h: 32, kind: 'target', owner: l });
    }
    taken.push(...targets);
    // 2. step label boxes: laid out once, then kept still. They are laid out again only when the user moves the camera or
    // resizes, a target leaves the view or is hidden, or a target moves under a box; each box keeps its slot if still free.
    const camSig = [camera.position.x, camera.position.y, camera.position.z, controls.target.x, controls.target.y, controls.target.z];
    const sizeSig = `${vw}x${c.size.h}`;
    // the page's own controls (breadcrumb, layer bar, scale bar) can appear or change size after the labels were laid out, e.g. on a
    // direct link to a place, before React has drawn the breadcrumb: lay out again whenever they move, or a box sits under one
    const uiList = taken.filter(t => t.kind === 'ui'), uiSig = uiList.map(t => [t.x, t.y, t.w, t.h].map(Math.round).join(',')).join(';');
    const underUi = stepLabels.some(l => l.ok && l.box && uiList.some(u => hit(l.box, u, 0)));
    const camMoved = !laidCam || camSig.some((v, i) => Math.abs(v - laidCam[i]) > 1e-4 * Math.max(1, camera.position.distanceTo(controls.target)));
    const okSig = stepLabels.map(l => l.ok ? 1 : 0).join('');
    const rings = stepLabels.filter(l => l.ok && !l.L.note).map(l => ({ x: l.sx - 14, y: l.sy - 14, w: 28, h: 28, l }));
    const covered = stepLabels.some(l => l.ok && l.box && (l.box.w !== l.el.offsetWidth || rings.some(r => r.l !== l && r.x + r.w > l.box.x - 2 && r.x < l.box.x + l.box.w + 2 && r.y + r.h > l.box.y - 2 && r.y < l.box.y + l.box.h + 2)));
    const need = settled && (laidKey !== key || camMoved || okSig !== laidOk || sizeSig !== laidSize || uiSig !== laidUi || underUi || covered);
    if (need) {
      const base = taken.filter(t => t.kind === 'ui' || t.kind === 'target');
      const items = stepLabels.filter(l => l.ok);
      if (laidKey !== key) items.forEach(l => { l.prev = null; });
      layoutColumns(items, base, vw, c.size.h);
      for (const l of stepLabels) if (!l.ok) l.box = null;
      laidKey = key; laidCam = camSig; laidOk = okSig; laidSize = sizeSig; laidUi = uiSig;
      // a label (or note) whose box did not fit anywhere stays hidden
      for (const l of items) if (l.box) { l.el.style.transform = `translate(${Math.round(l.box.x)}px, ${Math.round(l.box.y)}px)`; }
    }
    const segs = [];
    for (const l of stepLabels) {
      const box = settled && l.ok ? l.box : null, vis = !!box;
      l.el.style.opacity = vis ? 1 : 0; l.line.setAttribute('opacity', vis ? 1 : 0); l.ring.setAttribute('opacity', vis ? (l.L.note ? 0.9 : 0.9) : 0);
      if (vis) {
        taken.push({ ...box, kind: 'label' });
        const w = box.w, h = box.h;
        const ex = Math.min(Math.max(l.sx, box.x), box.x + w), ey = Math.min(Math.max(l.sy, box.y), box.y + h);
        const rr = l.L.note ? 4 : 12, len = Math.hypot(ex - l.sx, ey - l.sy) || 1, k = (rr + 2) / len;   // the leader starts at the ring, not its centre
        const seg = [l.sx + (ex - l.sx) * k, l.sy + (ey - l.sy) * k, ex, ey];
        l.line.setAttribute('x1', seg[0]); l.line.setAttribute('y1', seg[1]); l.line.setAttribute('x2', seg[2]); l.line.setAttribute('y2', seg[3]);
        segs.push(seg);
        l.ring.setAttribute('cx', l.sx); l.ring.setAttribute('cy', l.sy); l.ring.setAttribute('r', l.L.note ? 3.5 : (12 + 2 * Math.sin(now / 260)).toFixed(1));
      }
      report.push({ kind: l.L.note ? 'note' : 'label', text: l.L.text || l.part?.name, part: l.L.part || null, above: !!l.L.above, shown: vis, targetOk: l.ok, target: l.ok ? [l.sx, l.sy] : null, box: vis ? { x: box.x, y: box.y, w: box.w, h: box.h } : null });
    }
    // 3. live marks: a short note beside its subject; the subject point itself stays uncovered. A mark keeps its box while it
    // is still free and near its subject, so it does not creep with the wave
    const stepId = hasTl ? c.place().timeline.steps[c.timeline.state().stepIndex].id : null;
    const live = show ? (c.mainInstance().built.marks || []).filter(m => !m.steps || m.steps.includes(stepId)) : [];
    while (liveEls.length < live.length) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:0;top:0;max-width:240px;white-space:normal;color:#fff;font:600 12.5px/1.3 var(--font-body,sans-serif);padding:5px 9px;border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,0.18);pointer-events:none;';
      overlay.appendChild(el); liveEls.push(el);
    }
    liveEls.forEach((el, i) => {
      const m = live[i];
      if (!m) { el.style.opacity = 0; el._box = null; return; }
      if (el.textContent !== m.text) { el.textContent = m.text; el._box = null; }
      el.style.background = m.strong ? 'rgba(150,45,20,0.92)' : 'rgba(30,55,120,0.9)';
      const sp = toScreen(V3(m.at), vw);
      const subj = { x: sp.x - 26, y: sp.y - 26, w: 52, h: 52 };
      const w = el.offsetWidth, h = el.offsetHeight, others = [...taken, subj];
      let box = null;
      if (sp.front && el._box && now - (el._boxAt || 0) < 1e9) {
        const b = el._box, cx = b.x + w / 2, cy = b.y + h / 2;
        if (Math.hypot(cx - sp.x, cy - sp.y) < 170 && b.x >= 6 && b.y >= 6 && b.x + w <= vw - 6 && b.y + h <= c.size.h - 6 && !others.some(t => hit({ x: b.x, y: b.y, w, h }, t)) && !segs.some(s => segHitsRect(s, { x: b.x, y: b.y, w, h }, 2))) box = { x: b.x, y: b.y, w, h };
      }
      if (sp.front && !box) { box = placeBox(sp.x, sp.y, w, h, [[0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0]], others, vw, [40, 80, 130, 190], b => !segs.some(s => segHitsRect(s, b, 2))); if (box) { box.x = Math.round(box.x / 8) * 8; box.y = Math.round(box.y / 8) * 8; if (others.some(t => hit(box, t)) || box.x < 6 || box.x + w > vw - 6) { /* snapping broke it: use the exact spot */ } } }
      el._box = box;
      el.style.opacity = box ? 1 : 0;
      if (box) { el.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`; taken.push({ ...box, kind: 'mark' }, { ...subj, kind: 'subject' }); }
      report.push({ kind: 'mark', text: m.text, shown: !!box, box });
    });
    // 4. region labels sit at their fixed scene points; one that would cover a step label's target, a leader line or another box is dropped
    const curStep = hasTl ? c.place().timeline.steps[c.timeline.state().stepIndex].id : null;
    for (const { R, el } of regionEls) {
      const want = show && (!R.steps || R.steps.includes(curStep));
      const sp = toScreen(V3(R.at), vw);
      let box = null;
      if (want && sp.front) {
        const b0 = { x: sp.x - el.offsetWidth / 2, y: sp.y - el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight };
        const inView = b0.x >= 6 && b0.y >= 6 && b0.x + b0.w <= vw - 6 && b0.y + b0.h <= c.size.h - 6;
        if (inView && !taken.some(t => hit(b0, t)) && !segs.some(s => segHitsRect(s, b0, 3))) box = b0;
      }
      el.style.opacity = box ? 1 : 0;
      if (box) { el.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`; taken.push({ ...box, kind: 'region' }); }
      if (want) report.push({ kind: 'region', text: R.text, shown: !!box, box });
    }
    layoutReport = report;
  }
  // region label elements (built per place)
  let regionEls = [], regionKey = null, liveEls = [];
  function syncRegions(show) {
    const key = show ? `${c.current.id}` : null;
    if (key === regionKey) return;
    regionEls.forEach(r => r.el.remove()); regionEls = []; regionKey = key;
    liveEls.forEach(el => el.remove()); liveEls = [];
    if (key) for (const R of c.place().regions || []) {
      const el = document.createElement('div');
      el.textContent = R.text;
      el.style.cssText = 'position:absolute;left:0;top:0;color:rgba(40,30,25,0.8);font:600 12px/1.2 var(--font-body,sans-serif);letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:5px;background:rgba(255,255,255,0.6);white-space:nowrap;pointer-events:none;opacity:0;';
      overlay.appendChild(el); regionEls.push({ R, el });
    }
  }
  function updateStepLabels(showLabels, show = true) { syncRegions(true); layoutOverlays(show, showLabels); }

  Object.assign(c, { overlay, tip, updateMarkers, updateLabels, updateStepLabels, layoutReport: () => layoutReport });
}
