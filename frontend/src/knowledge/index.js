// The knowledge graph as the app sees it: a small loader over the JSON files in this folder.
// Format: KNOWLEDGE.md. Nothing here is copied into code; places and panels ask for what they need.
//   sources.json            the source registry (one entry per citable work)
//   models/<id>.json        quantitative models, and models/<id>.results.json (written by scripts/knowledge-results.mjs)
//   steps/<placeId>.json    the order of steps (prev/next across places), the models and sources of each step
//   parts-index.json        every place and part (generated: scripts/build-parts-index.mjs)
//   atlas-index.json        the atlas's body pages and disease events (generated: scripts/build-atlas-index.mjs)
import SOURCES from './sources.json';
import PARTS from './parts-index.json';
import ATLAS from './atlas-index.json';
import { xrefsFor, xrefUrl } from '../lib/explorer/xrefs.js';
import { steps, stepFileList, stepKnowledge, splitStepId, attachKnowledge } from './steps.js';

export { steps, stepFileList, stepKnowledge, splitStepId, attachKnowledge };

const modelFiles = import.meta.glob('./models/*.json', { eager: true, import: 'default' });

export const sources = SOURCES;
export const models = {}, results = {};
for (const [path, data] of Object.entries(modelFiles)) {
  if (path.endsWith('.results.json')) results[data.model] = data; else models[data.id] = data;
}

export const getSource = id => sources[id] || null;
export const getModel = id => models[id] || null;

// ---------- sources ----------
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
export const familyOf = a => a.replace(/\s+[A-Z]{1,4}$/, '');   // "van Meer G" -> "van Meer"
const byKey = new Map();
for (const s of Object.values(sources)) byKey.set(`${norm(familyOf(s.authors[0]))}|${s.year}`, s.id);

// A place file cites as { cite: 'Hodgkin & Huxley, J Physiol 1952;117:500-544', note }. Find the registry entry:
// the first author's family name plus the first four-digit year in the citation.
export function resolveCite(c) {
  if (c && typeof c === 'object' && c.id) return c.id;   // a level package's source reference already carries the registry id
  const cite = typeof c === 'string' ? c : c && c.cite;
  if (!cite) return null;
  const year = (cite.match(/\b(1[89]\d\d|20\d\d)\b/) || [])[1];
  const first = cite.split(/\s*(?:,| &| et al)/)[0];
  return byKey.get(`${norm(first)}|${year}`) || null;
}

const SHORT = a => { const n = familyOf(a.authors[0]); return a.authors.length > 2 ? `${n} et al.` : a.authors.length === 2 ? `${n} & ${familyOf(a.authors[1])}` : n; };
export const shortCite = s => `${SHORT(s)} ${s.year}`;
export const sourceTitle = s => s.title;
export const sourceWhere = s => [s.container, s.volume && `${s.volume}`, s.pages && `${s.pages}`].filter(Boolean).join(' ');

// ---------- models ----------
export const modelsForStep = step => (step && step.models || []).map(getModel).filter(Boolean);

// ---------- places and parts ----------
export const places = Object.fromEntries(PARTS.places.map(p => [p.id, p]));
export const partList = PARTS.parts;
export const atlas = ATLAS;
export const childrenOf = id => PARTS.places.filter(p => p.parent === id);
export function ancestors(id) {
  const out = []; let p = places[id];
  while (p && p.parent) { p = places[p.parent]; if (p) out.push(p); }
  return out;
}

const xrefIds = (placeId, partId) => xrefsFor(placeId, partId).map(x => x[0]);

// everything a part card links to. partId = null describes the place itself.
export function cardLinks(placeId, partId, bodyId) {
  const here = places[placeId];
  const myX = new Set(xrefIds(placeId, partId));
  const body = bodyId || null;
  // another part is "the same thing" if it shares a standard id; the atlas body page decides only for a part with the same id, or when neither has a standard id
  const same = p => !(p.place === placeId && p.id === partId) && (p.xrefs.some(([x]) => myX.has(x)) || (!!body && p.body === body && (p.id === partId || (!myX.size && !p.xrefs.length))));
  // the place where this is the subject: its own standard id or body page matches
  const subject = partId ? PARTS.places.find(p => p.id !== placeId && p.xrefs.some(([x]) => myX.has(x))) || PARTS.places.find(p => p.id !== placeId && !!body && p.body === body) || null : null;
  const matches = partList.filter(same);
  const appearsIn = [];
  for (const m of matches) {
    if (m.place === placeId || (subject && m.place === subject.id) || appearsIn.some(a => a.place.id === m.place)) continue;
    appearsIn.push({ place: places[m.place], partName: m.name, partId: m.id });
  }
  const events = body ? ATLAS.events.filter(e => e.parts.includes(body)) : [];
  const diseases = [];
  for (const e of events) {
    let d = diseases.find(x => x.dz === e.dz);
    if (!d) diseases.push(d = { dz: e.dz, name: e.dzName, events: [] });
    d.events.push(e);
  }
  const partOf = partId ? [here, ...ancestors(placeId)] : ancestors(placeId);
  const contains = partId ? (subject && subject.parent === placeId ? [subject] : []) : childrenOf(placeId);
  return {
    learnMore: body && ATLAS.bodyPages[body] ? { href: `/science#/part/${body}`, name: ATLAS.bodyPages[body].name } : null,
    subject, appearsIn, diseases, partOf, contains,
    xrefs: xrefsFor(placeId, partId).map(([id, label]) => ({ id, label, url: xrefUrl(id) })),
  };
}
export const eventHref = e => `/science#/disease/${e.dz}/node/${e.id}`;
