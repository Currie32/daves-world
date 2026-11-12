// Writes src/knowledge/parts-index.json: every explorer place and part, from the place files themselves.
// Run with vite-node (the places are ES modules that import three.js):  npx vite-node scripts/build-parts-index.mjs
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPartsIndex } from '../src/knowledge/buildPartsIndex.js';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src/knowledge/parts-index.json');
const idx = buildPartsIndex();
writeFileSync(out, JSON.stringify(idx, null, 1) + '\n');
console.log(`parts-index.json: ${idx.places.length} places, ${idx.parts.length} parts`);
