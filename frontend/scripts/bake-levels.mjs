// Bakes the level packages (src/lib/explorer/levels/<id>/bake.js -> public/explorer/levels/<id>.<hash>/ and levels.json).
// A level is baked only when the hash of its inputs changed or its directory is missing; --force bakes all.
// Run with vite-node (the generators are ES modules that import three.js):  npm run bake:levels [-- --force]
import { bakeAll } from '../src/lib/explorer/levels/bake.js';

const force = process.argv.includes('--force');
const t0 = Date.now();
const done = await bakeAll({ force });
console.log(`levels: ${done.filter(d => !d.skipped).length} baked, ${done.filter(d => d.skipped).length} up to date (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
