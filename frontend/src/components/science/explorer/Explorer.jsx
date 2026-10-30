import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import levels, { trail } from '../../../data/science/levels';
import { DOMAINS, conceptById } from '../../../data/science/concepts';
import sources from '../../../data/science/sources';
import { CiteContext } from '../shared';
import { RichText } from '../ui';
import { LabelPortal, X } from './util';
import { SCENES } from './scenes';
import { useIsMobile } from '../../../hooks/useIsMobile';

const DIVE_MS = 700;
const ARRIVE_MS = 900;
const ease = t => 1 - Math.pow(1 - t, 3);

// Moves the camera: a dive toward the clicked point, then an arrival into the
// next level's home view. Orbit controls are off while it runs.
function CameraRig({ rigRef, controlsRef, home }) {
  const { camera } = useThree();
  useFrame(() => {
    const r = rigRef.current;
    const c = controlsRef.current;
    if (!r || !c) return;
    const now = performance.now();
    if (r.mode === 'dive') {
      const t = ease(Math.min(1, (now - r.t0) / DIVE_MS));
      camera.position.lerpVectors(r.fromPos, r.toPos, t);
      c.target.lerpVectors(r.fromTarget, r.point, t);
      c.update();
    } else if (r.mode === 'arrive') {
      const t = ease(Math.min(1, (now - r.t0) / ARRIVE_MS));
      camera.position.lerpVectors(r.fromPos, r.toPos, t);
      c.target.copy(r.target);
      c.update();
      if (t >= 1) r.mode = 'idle';
    }
  });
  // On each new level, start pulled back and glide into the home view.
  useEffect(() => {
    const c = controlsRef.current;
    const pos = new THREE.Vector3(...home.position);
    const target = new THREE.Vector3(...(home.target || [0, 0, 0]));
    const dir = pos.clone().sub(target);
    rigRef.current = {
      mode: 'arrive',
      t0: performance.now(),
      fromPos: target.clone().add(dir.multiplyScalar(0.35)),
      toPos: pos,
      target,
    };
    camera.position.copy(rigRef.current.fromPos);
    if (c) {
      c.target.copy(target);
      c.update();
    }
  }, [home, camera, controlsRef, rigRef]);
  return null;
}

export default function Explorer() {
  const [params, setParams] = useSearchParams();
  const levelId = levels[params.get('level')] ? params.get('level') : 'body';
  const level = levels[levelId];
  const scene = SCENES[levelId];
  const mobile = useIsMobile();
  const [fade, setFade] = useState(0);
  const [sceneState, setSceneState] = useState({});
  const [note, setNote] = useState(null);
  const rig = useRef(null);
  const controls = useRef(null);
  const busy = useRef(false);
  // The route actually taken (so the breadcrumb follows how you got here, not
  // just each level's default parent). Falls back to the default trail when the
  // URL changes some other way (back button, shared link).
  const [path, setPath] = useState(() => trail(levelId));
  const crumbs = path[path.length - 1] === levelId ? path : trail(levelId);
  const overlay = useRef(null);

  const setLevel = useCallback(id => {
    setParams(p => {
      const next = new URLSearchParams(p);
      if (id === 'body') next.delete('level');
      else next.set('level', id);
      return next;
    });
    setNote(null);
  }, [setParams]);

  // Dive toward a world-space point, fade out, switch level, fade back in.
  const dive = useCallback((to, point) => {
    if (busy.current || !levels[to]) return;
    busy.current = true;
    const c = controls.current;
    const cam = c?.object;
    if (cam && point) {
      const p = new THREE.Vector3(...point);
      rig.current = {
        mode: 'dive',
        t0: performance.now(),
        fromPos: cam.position.clone(),
        toPos: p.clone().add(cam.position.clone().sub(p).multiplyScalar(0.12)),
        fromTarget: c.target.clone(),
        point: p,
      };
    }
    setFade(1);
    const from = levelId;
    setTimeout(() => {
      setPath(prev => [...(prev[prev.length - 1] === from ? prev : trail(from)), to]);
      setLevel(to);
      setTimeout(() => {
        setFade(0);
        busy.current = false;
      }, 120);
    }, DIVE_MS);
  }, [setLevel, levelId]);

  const onHotspot = useCallback((h, point) => {
    if (h.to) dive(h.to, point);
    else if (h.concept) setNote({ ...h, kind: 'concept' });
    else setNote(h);
  }, [dive]);

  const home = useMemo(() => scene?.camera || { position: [0, 0, 16] }, [scene]);
  const { Component, Controls } = scene || {};

  // Number the citations in this level's text.
  const texts = [level.blurb, level.credit || ''];
  const cites = {};
  let n = 1;
  for (const t of texts) for (const m of t.matchAll(/\[@([^\]]+)\]/g)) for (const k of m[1].split(',')) if (!cites[k.trim()]) cites[k.trim()] = n++;

  return (
    <CiteContext.Provider value={cites}>
      <style>{`
        @keyframes sx-pulse { 0%,100% { box-shadow: 0 0 0 0 currentColor; } 50% { box-shadow: 0 0 0 5px transparent; } }
        .sx-pulse { animation: sx-pulse 1.8s ease-out infinite; }
      `}</style>
      <div style={{
        display: 'grid',
        gridTemplateColumns: mobile ? '1fr' : 'minmax(0, 1fr) 330px',
        background: X.bg,
        borderRadius: 14,
        overflow: 'hidden',
        border: '1px solid #1f2b38',
        color: '#e8eef5',
      }}>
        <div ref={overlay} style={{ position: 'relative', height: mobile ? '62vh' : 'min(78vh, 760px)', minHeight: 420 }}>
          <LabelPortal.Provider value={overlay}>
          <Canvas
            camera={{ position: home.position, fov: 40, near: 0.01, far: 500 }}
            dpr={[1, 2]}
            gl={{ antialias: true }}
            style={{ background: `radial-gradient(ellipse at 50% 40%, #1d2a3a 0%, ${X.bg} 75%)` }}
          >
            <Suspense fallback={null}>
              {Component && (
                <Component
                  key={levelId}
                  level={level}
                  state={sceneState[levelId] || {}}
                  onHotspot={onHotspot}
                />
              )}
            </Suspense>
            <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} enablePan={false} />
            <CameraRig rigRef={rig} controlsRef={controls} home={home} />
          </Canvas>
          </LabelPortal.Provider>

          {/* breadcrumb + scale */}
          <div style={{ position: 'absolute', top: 12, left: 14, right: 14, display: 'flex', justifyContent: 'space-between', gap: 10, pointerEvents: 'none' }}>
            <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', fontSize: 12.5, pointerEvents: 'auto' }}>
              {crumbs.map((id, i) => (
                <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {i > 0 && <span style={{ opacity: 0.45 }}>›</span>}
                  <button
                    onClick={() => { if (id !== levelId) { setPath(crumbs.slice(0, i + 1)); setLevel(id); } }}
                    style={{
                      background: id === levelId ? 'rgba(255,178,122,0.18)' : 'rgba(15,23,32,0.6)',
                      color: id === levelId ? '#ffb27a' : '#c9d6e3',
                      border: '1px solid #2b3b4d',
                      borderRadius: 999,
                      padding: '2px 9px',
                      cursor: id === levelId ? 'default' : 'pointer',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12.5,
                    }}
                  >
                    {levels[id].title}
                  </button>
                </span>
              ))}
            </nav>
            <div style={{ fontSize: 12, color: '#9fb2c6', background: 'rgba(15,23,32,0.6)', border: '1px solid #2b3b4d', borderRadius: 6, padding: '2px 8px', height: 'fit-content', whiteSpace: 'nowrap' }}>
              Scale {level.scale}
            </div>
          </div>
          <div style={{ position: 'absolute', bottom: 10, left: 14, fontSize: 11.5, color: '#8597aa', pointerEvents: 'none' }}>
            Drag to rotate · scroll to zoom · click a marker to dive in{level.stylised ? ' · stylised illustration' : ''}
          </div>
          <div style={{ position: 'absolute', inset: 0, background: X.bg, opacity: fade, transition: `opacity ${fade ? DIVE_MS * 0.9 : 500}ms ease`, pointerEvents: 'none' }} />
        </div>

        {/* side panel */}
        <aside style={{ padding: '1rem 1.1rem 1.1rem', borderLeft: mobile ? 'none' : '1px solid #1f2b38', borderTop: mobile ? '1px solid #1f2b38' : 'none', overflowY: 'auto', maxHeight: mobile ? 'none' : 'min(78vh, 760px)', fontSize: 14, lineHeight: 1.55 }}>
          <div style={{ fontSize: 11, letterSpacing: '0.08em', color: '#8597aa' }}><span style={{ textTransform: 'uppercase' }}>Level {crumbs.length}</span> · scale {level.scale}</div>
          <h2 style={{ margin: '0.15rem 0 0.5rem', fontSize: '1.5rem', color: '#fff' }}>{level.title}</h2>
          <p style={{ margin: '0 0 0.8rem', color: '#d4dde7' }} className="sx-dark-text"><RichText text={level.blurb} /></p>

          {Controls && (
            <div style={{ marginBottom: '0.9rem' }}>
              <Controls
                state={sceneState[levelId] || {}}
                setState={patch => setSceneState(s => ({ ...s, [levelId]: { ...(s[levelId] || {}), ...patch } }))}
              />
            </div>
          )}

          {note && (
            <div style={{ background: '#16212d', border: '1px solid #2b3b4d', borderRadius: 8, padding: '0.6rem 0.75rem', marginBottom: '0.9rem' }}>
              <div style={{ fontWeight: 600, color: '#fff' }}>{note.label}</div>
              {note.note && <div style={{ color: '#c9d6e3' }}>{note.note}</div>}
              {note.concept && (
                <Link to={`/science/${note.concept}`} style={{ color: '#ffb27a' }}>
                  Open the {conceptById[note.concept].title} topic →
                </Link>
              )}
            </div>
          )}

          {level.hotspots.some(h => h.to) && (
            <PanelSection title="Zoom in to">
              {level.hotspots.filter(h => h.to).map(h => (
                <button key={h.id} onClick={() => dive(h.to)} style={chipStyle('#ffb27a')}>⤢ {h.label}</button>
              ))}
            </PanelSection>
          )}
          {crumbs.length > 1 && (
            <PanelSection title="Zoom out to">
              <button onClick={() => { setPath(crumbs.slice(0, -1)); setLevel(crumbs[crumbs.length - 2]); }} style={chipStyle('#9fb2c6')}>
                ↖ {levels[crumbs[crumbs.length - 2]].title}
              </button>
            </PanelSection>
          )}
          <PanelSection title="Related topics">
            {level.topics.map(id => (
              <Link key={id} to={`/science/${id}`} style={{ ...chipStyle(DOMAINS[conceptById[id].domain].color), textDecoration: 'none' }}>
                {conceptById[id].title} →
              </Link>
            ))}
          </PanelSection>

          {Object.keys(cites).length > 0 && (
            <div style={{ borderTop: '1px solid #1f2b38', marginTop: '0.9rem', paddingTop: '0.6rem', fontSize: 12, color: '#9fb2c6' }}>
              {level.credit && <div style={{ marginBottom: 4 }}>3D data: <RichText text={level.credit} /></div>}
              <ol style={{ listStyle: 'decimal', paddingLeft: '1.2rem', margin: 0 }}>
                {Object.entries(cites).sort((a, b) => a[1] - b[1]).map(([k, i]) => {
                  const s = sources[k];
                  if (!s) return null;
                  return (
                    <li key={k} id={`ref-${i}`} value={i} style={{ marginBottom: 3 }}>
                      {s.authors.split(',')[0]} et al. <a href={s.doi ? `https://doi.org/${s.doi}` : s.url} target="_blank" rel="noopener noreferrer" style={{ color: '#ffb27a' }}>{s.title}</a>. {s.journal}{s.year ? `, ${s.year}` : ''}.
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </CiteContext.Provider>
  );
}

function PanelSection({ title, children }) {
  return (
    <div style={{ marginBottom: '0.8rem' }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8597aa', marginBottom: 5 }}>{title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{children}</div>
    </div>
  );
}

const chipStyle = color => ({
  background: 'transparent',
  color: '#e8eef5',
  border: `1.5px solid ${color}`,
  borderRadius: 999,
  padding: '3px 10px',
  fontSize: 13,
  cursor: 'pointer',
  fontFamily: 'var(--font-body)',
  display: 'inline-block',
});
