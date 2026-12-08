import { useEffect, useRef, useState } from 'react';
import { createEngine } from '../lib/explorer/engine';
import * as registry from '../lib/explorer/registry';
import { loadLevel, isReady } from '../lib/explorer/levels/loader';
import Breadcrumb from '../components/explorer/Breadcrumb';
import PlacesMap from '../components/explorer/PlacesMap';
import ScaleBar from '../components/explorer/ScaleBar';
import PartCard from '../components/explorer/PartCard';
import StepList from '../components/explorer/StepList';
import Timeline from '../components/explorer/Timeline';
import LayerToggle from '../components/explorer/LayerToggle';
import LookToggle from '../components/explorer/LookToggle';
import StepCaption from '../components/explorer/StepCaption';
import TourBar from '../components/explorer/TourBar';
import ContextMap from '../components/explorer/ContextMap';
import TracePanel from '../components/explorer/TracePanel';
import HowItWorks from '../components/explorer/HowItWorks';
import HowButton from '../components/explorer/HowButton';
import { modelsForStep } from '../knowledge';
import { splitStepId } from '../knowledge/steps.js';

const CSS = `
.bx-root{position:relative;width:100%;height:calc(100dvh - 116px);min-height:460px;overflow:hidden;background:linear-gradient(#f4f1ec,#d8d2c8);font-family:var(--font-body);color:var(--color-text);}
.bx-stage{position:absolute;top:0;bottom:var(--dock,0px);left:0;right:min(364px,calc(38vw + 24px));}
.bx-dock{position:absolute;left:12px;bottom:12px;right:min(364px,calc(38vw + 24px));z-index:3;display:flex;flex-direction:column;gap:8px;pointer-events:none;}
.bx-dock > *{pointer-events:auto;}
.bx-canvas{position:absolute;inset:0;}
.bx-card{background:rgba(255,255,255,0.92);border:1px solid var(--color-border);border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,0.08);backdrop-filter:blur(4px);}
.bx-crumbs{position:absolute;left:12px;top:12px;padding:0.4rem 0.7rem;font-size:0.85rem;max-width:calc(100% - 200px);z-index:3;}
.bx-link{background:none;border:none;padding:0;font:inherit;color:var(--color-accent);cursor:pointer;}
.bx-link:hover{text-decoration:underline;}
.bx-scale{position:absolute;left:12px;bottom:12px;padding:0.35rem 0.6rem;z-index:3;text-align:center;}
.bx-scale.up{bottom:calc(var(--dock,0px) + 8px);}
.bx-caption{padding:0.55rem 0.8rem;font-size:0.92rem;line-height:1.45;min-height:8.2em;box-sizing:border-box;}   /* steady height: the 3D view above does not jump between steps */
.bx-caption b{color:var(--color-accent);margin-right:0.35rem;}
.bx-about summary{cursor:pointer;font:600 0.82rem var(--font-body);color:var(--color-text-muted);}
.bx-layers{position:absolute;left:50%;top:12px;transform:translateX(-50%);padding:0.3rem 0.45rem;display:flex;align-items:center;gap:4px;z-index:3;}
.bx-seg{border:1px solid var(--color-border);background:#fff;border-radius:999px;padding:0.2rem 0.65rem;font:600 0.76rem var(--font-body);cursor:pointer;color:var(--color-text);}
.bx-seg.on{background:var(--color-accent);border-color:var(--color-accent);color:#fff;}
.bx-tourbar{position:absolute;right:calc(min(364px,calc(38vw + 24px)) + 12px);bottom:12px;z-index:3;display:flex;gap:6px;align-items:center;}
.bx-tourbar .bx-seg{padding:0.35rem 0.8rem;font-size:0.82rem;box-shadow:0 2px 10px rgba(0,0,0,0.12);}
.bx-panel{position:absolute;right:12px;top:12px;bottom:12px;width:min(340px,38vw);overflow:auto;z-index:3;display:flex;flex-direction:column;gap:10px;}
.bx-block{padding:0.8rem 0.9rem;}
.bx-panel .bx-block{background:rgba(255,255,255,0.94);border:1px solid var(--color-border);border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,0.08);}
.bx-open{display:inline-block;margin-top:0.55rem;font-size:0.84rem;font-weight:600;color:var(--color-accent);}
.bx-open:hover{text-decoration:underline;}
.bx-x{background:none;border:none;font-size:1.3rem;line-height:1;cursor:pointer;color:var(--color-text-muted);padding:0 2px;}
.bx-sources{margin-top:0.5rem;font-size:0.76rem;color:var(--color-text-muted);}
.bx-sources summary{cursor:pointer;font-weight:600;}
.bx-sources ul{margin:0.3rem 0 0;padding-left:1.1rem;}
.bx-step{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:none;border:none;border-radius:8px;padding:0.35rem 0.4rem;font:500 0.86rem var(--font-body);cursor:pointer;color:var(--color-text);}
.bx-step:hover{background:#f6f1ea;}
.bx-step.on{background:#fbece3;}
.bx-num{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--color-border);font-size:0.72rem;font-weight:700;flex:none;}
.bx-step.on .bx-num{background:var(--color-accent);color:#fff;}
.bx-steptext{font-size:0.84rem;line-height:1.5;padding:0.3rem 0.4rem 0.5rem 1.8rem;}
.bx-timeline{padding:0.45rem 0.6rem;display:flex;align-items:center;gap:6px;}
.bx-btn{border:1px solid var(--color-border);background:#fff;border-radius:8px;width:34px;height:30px;cursor:pointer;font-size:0.8rem;color:var(--color-text);}
.bx-play{width:42px;background:var(--color-accent);border-color:var(--color-accent);color:#fff;}
.bx-scrub{position:relative;flex:1;height:22px;min-width:80px;}
.bx-scrub input{position:relative;width:100%;margin:0;height:22px;accent-color:var(--color-accent);background:transparent;}
.bx-speeds{display:flex;gap:3px;}
.bx-traces{display:flex;flex-direction:column;gap:6px;padding:0.5rem 0.4rem;}
.bx-trace{background:none;border:none;box-shadow:none;backdrop-filter:none;}
.bx-trace canvas{max-width:100%;}
.bx-handle{display:none;}
.bx-dup{display:none;}
.bx-steptext .bx-sources{margin-top:0;}
@media (max-width:1250px) and (min-width:701px){
  .bx-layers{left:12px;transform:none;top:52px;}
}
@media (max-width:700px){
  .bx-root{height:calc(100dvh - 104px);}
  .bx-stage{right:0;bottom:0;}
  .bx-dock{left:8px;right:8px;bottom:calc(46px + 8px);}
  .bx-dock.sheetopen{bottom:calc(44% + 8px);}
  .bx-crumbs{max-width:calc(100% - 96px);font-size:0.78rem;padding:0.3rem 0.5rem;}
  .bx-layers{left:12px;right:12px;transform:none;justify-content:center;flex-wrap:wrap;top:84px;}
  .bx-panel{left:0;right:0;top:auto;bottom:0;width:auto;max-height:44%;border-radius:14px 14px 0 0;background:rgba(255,255,255,0.97);padding:0 10px 10px;gap:8px;box-shadow:0 -2px 12px rgba(0,0,0,0.15);}
  .bx-panel.collapsed{max-height:46px;overflow:hidden;}
  .bx-handle{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:inherit;border:none;padding:0.7rem 4px 0.5rem;font:600 0.9rem var(--font-display);width:100%;cursor:pointer;color:var(--color-text);z-index:1;}
  .bx-panel .bx-block{box-shadow:none;}
  .bx-timeline{flex-wrap:wrap;gap:4px;padding:0.35rem 0.45rem;}
  .bx-scrub{order:5;flex-basis:100%;}
  .bx-scale,.bx-scale.up{top:52px;bottom:auto;left:auto;right:12px;}
  .bx-tourbar{right:8px;bottom:calc(46px + 8px);}
  .bx-caption{display:none;}
  .bx-dup{display:block;}
  .bx-btn{width:30px;height:28px;}
}
`;

export default function BodyExplorer() {
  const holder = useRef(null);
  const dock = useRef(null), root = useRef(null);
  const [api, setApi] = useState(null);
  const [st, setSt] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState(null);
  const [how, setHow] = useState(false);   // the "How the model works" panel
  const pendingStep = useRef(null);   // a step in another place to open once we have flown there
  // the 3D view ends where the caption and timeline begin, so text never covers the scene
  const touring = !!(st && st.mode === 'tour' && st.timeline);   // explore mode (the default) has no dock; a tour shows it
  const hasTimeline = touring;
  useEffect(() => {
    const el = dock.current, r = root.current;
    if (!r) return undefined;
    if (!el) { r.style.setProperty('--dock', '0px'); return undefined; }
    const set = () => r.style.setProperty('--dock', window.matchMedia('(max-width:700px)').matches ? '0px' : `${el.offsetHeight + 20}px`);
    set();
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => ro.disconnect();
  }, [hasTimeline, sheet]);

  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [startName, setStartName] = useState(null);   // the first level is a package that is still being fetched
  useEffect(() => {
    // #place opens the place in explore mode; #place&tour=2 opens its tour at the second stop (1-based)
    const [hashStart, ...hashRest] = (window.location.hash || '').replace('#', '').split('&');
    const hashTour = Number((hashRest.find(x => x.startsWith('tour=')) || '').slice(5)) || 0;
    const start = registry.get(hashStart) ? hashStart : 'brain';
    let eng = null, off = null, onHash = null, cancelled = false, retry = null;
    const launch = () => {
      try {
        const sp = new URLSearchParams(window.location.search);
        eng = createEngine(holder.current, { start, nav: sp.get('nav'), paused: sp.has('still') });   // ?still: the ambient clock stands still (deterministic pictures)
      } catch (e) {
        // The browser refused a 3D context (too many open, or the GPU was reset). Retry on our own a few
        // times, a little later each time, before asking the reader to do anything.
        setError(e.message || 'Could not start 3D graphics.');
        if (attempt < 4) retry = setTimeout(() => setAttempt(a => a + 1), 800 * (attempt + 1));
        return;
      }
      setError(null);
      setStartName(null);
      window.__explorer = eng;
      if (hashTour > 0) eng.startTour(hashTour - 1, { play: false });
      setApi(eng);
      off = eng.onState(s => setSt(s));
      onHash = () => { const h = window.location.hash.replace('#', '').split('&')[0]; if (h && h !== eng.getState().placeId) eng.goTo(h); };
      window.addEventListener('hashchange', onHash);
    };
    if (isReady(start)) launch();
    else {
      // a packaged level (levels/loader.js): fetch and decode it before the engine starts
      setStartName(registry.get(start).name);   // eslint-disable-line react-hooks/set-state-in-effect
      loadLevel(start).then(() => { if (!cancelled) launch(); }, e => { if (!cancelled) { setStartName(null); setLoadError(e.message || 'Could not load this level.'); } });
    }
    return () => {
      cancelled = true;
      clearTimeout(retry);
      if (off) off();
      if (onHash) window.removeEventListener('hashchange', onHash);
      if (eng) {
        eng.dispose();
        if (window.__explorer === eng) delete window.__explorer;
      }
    };
  }, [attempt]);

  // keep the URL hash in step with the level
  const wantHash = st ? `#${st.placeId}${touring ? `&tour=${st.timeline.stepIndex + 1}` : ''}` : null;
  useEffect(() => {
    if (st && !st.transitioning && window.location.hash !== wantHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${wantHash}`);
    }
  }, [wantHash, st && st.transitioning]); // eslint-disable-line react-hooks/exhaustive-deps

  // Before / Next links: open a step in this place, or fly to another place and open it there
  const openStep = (e, sid) => {
    const [pl, sp] = splitStepId(sid), i = e.getState().timeline ? e.getState().timeline.steps.findIndex(x => x.id === sp) : -1;
    if (pl === e.getState().placeId && i >= 0) { if (e.getState().mode === 'tour') e.goToStep(i); else e.startTour(i, { play: false }); return true; }
    return false;
  };
  const goStep = sid => {
    if (!api) return;
    if (openStep(api, sid)) return;
    pendingStep.current = { sid, at: Date.now() };
    api.goTo(splitStepId(sid)[0]);
  };
  useEffect(() => {
    const p = pendingStep.current;
    if (!p || !api || !st || st.transitioning) return;
    if (Date.now() - p.at > 20000) { pendingStep.current = null; return; }
    if (openStep(api, p.sid)) pendingStep.current = null;
  });

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (st && st.selected) setSheet(true); }, [st && st.selected && st.selected.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const curStep = touring ? st.timeline.steps[st.timeline.stepIndex] : null;
  const howOpen = how && !!curStep && modelsForStep(curStep).length > 0;
  // the 3D view narrows when the panel opens or closes: re-frame the current step for the new width
  useEffect(() => { if (!api) return undefined; const id = setTimeout(() => api.setFocus(api.getState().focus), 450); return () => clearTimeout(id); }, [howOpen, api]);

  return (
    <div className={`bx-root${howOpen ? ' how' : ''}`} ref={root} role="application" aria-label="Body Explorer: a zoomable 3D body">
      <style>{CSS}</style>
      <div className="bx-stage">
        <div className="bx-canvas" ref={holder} />
        {st && api && st.layer === 'side' && st.hasLayers && (
          <>
            <div className="bx-card" style={{ position: 'absolute', left: '25%', top: 56, transform: 'translateX(-50%)', padding: '2px 10px', fontSize: '0.78rem', fontWeight: 600, zIndex: 2 }}>Healthy</div>
            <div className="bx-card" style={{ position: 'absolute', left: '75%', top: 56, transform: 'translateX(-50%)', padding: '2px 10px', fontSize: '0.78rem', fontWeight: 600, zIndex: 2, color: '#8a2b1e' }}>Alzheimer&rsquo;s</div>
          </>
        )}
      </div>
      {(startName || (st && st.loading)) && (
        <div className="bx-card" style={{ position: 'absolute', left: 12, top: 92, padding: '0.25rem 0.7rem', fontSize: '0.8rem', color: 'var(--color-text-muted)', zIndex: 3 }} role="status">
          Loading {startName || st.loadingName}…
        </div>
      )}
      {loadError && (
        <div className="bx-card" style={{ position: 'absolute', left: 16, top: 70, right: 16, padding: '1rem', zIndex: 4 }}>
          <strong>This part of the explorer could not be loaded.</strong> Check your connection and reload the page.
          <div style={{ marginTop: 6, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Details: {loadError}</div>
        </div>
      )}
      {error && (
        <div className="bx-card" style={{ position: 'absolute', left: 16, top: 70, right: 16, padding: '1rem', zIndex: 4 }}>
          {attempt < 4 ? <>Starting 3D graphics… (attempt {attempt + 2})</> : <>
            <strong>The browser won't start 3D graphics right now.</strong> This usually happens after the graphics chip was reset, or when many 3D tabs have been open.
            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="bx-seg on" onClick={() => setAttempt(0)}>Try again</button>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>If that fails: close other tabs that show 3D, then reload. As a last resort, quit and reopen the browser.</span>
            </div>
            <div style={{ marginTop: 6, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Details: {error}</div>
          </>}
        </div>
      )}
      {st && api && (
        <>
          <Breadcrumb path={st.path} onGo={id => api.goTo(id)} nav={st.nav} api={api} />
          <PlacesMap places={registry.all()} placeId={st.placeId} onGo={id => api.goTo(id)} />
          <ScaleBar scale={st.scale} up={touring} />

          {st.looks && !st.hasLayers && <LookToggle looks={st.looks} here={st.looksHere} look={st.look} onChange={l => api.setLook(l)} focus={st.focus} onFocus={touring ? f => api.setFocus(f) : null} />}
          {st.hasLayers && <LayerToggle layer={st.layer} onChange={l => api.setLayer(l)} focus={st.focus} onFocus={touring ? f => api.setFocus(f) : null} />}
          {touring && (
            <div className={`bx-dock${sheet ? ' sheetopen' : ''}`} ref={dock}>
              <StepCaption timeline={st.timeline} layer={st.layer} stopAtSteps={st.stopAtSteps} onGoTo={id => api.goTo(id)} onStepLink={goStep} onHow={() => setHow(true)} />
              <Timeline timeline={st.timeline} api={api} sheetOpen={sheet} stopAtSteps={st.stopAtSteps} onEnd={() => api.endTour()} />
            </div>
          )}
          {!touring && <TourBar stops={st.tourStops} paused={st.paused} onTour={() => api.startTour(0)} onPause={() => api.togglePaused()} />}
          <aside className={`bx-panel${sheet ? '' : ' collapsed'}`} aria-label="Details">
            <button type="button" className="bx-handle" onClick={() => setSheet(v => !v)} aria-expanded={sheet}>
              <span>{st.selected ? st.selected.name : st.place.name}</span><span aria-hidden="true">{sheet ? '▾' : '▴'}</span>
            </button>
            <PartCard selected={st.selected} place={st.place} onClear={() => api.select(null)} compact={touring} placeId={st.placeId} onGoPlace={id => api.goTo(id)} onGoTo={id => api.goTo(id)} />
            <ContextMap placeId={st.placeId} onGo={id => api.goTo(id)} onFlyIn={() => api.flyFrom('neuron')} />
            {st.panels && st.panels.length > 0 && (
              <section className="bx-block bx-traces" aria-label="Live measurements">
                {st.panels.filter(p => p.kind === 'trace').map(p => <TracePanel key={`${st.placeId}:${p.id}`} api={api} desc={p} />)}
              </section>
            )}
            <StepList timeline={touring ? st.timeline : null} layer={st.layer} onStep={i => api.goToStep(i)} onGoTo={id => api.goTo(id)} onStepLink={goStep} />
            {curStep && modelsForStep(curStep).length > 0 && <section className="bx-block"><HowButton step={curStep} onOpen={() => setHow(true)} /></section>}
          </aside>
          <HowItWorks open={howOpen} onClose={() => setHow(false)} st={st} api={api} step={curStep} />
        </>
      )}
    </div>
  );
}
