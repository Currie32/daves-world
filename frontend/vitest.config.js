import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';

// vite.config.js stays untouched (the main checkout has local edits to it). Threads and two workers use much less memory than the
// default forks, one per core less one. Test files that need forks (WASM, workers, global state) would go in test.poolMatchGlobs.
// TODO (w1 measurement phase): try test.isolate: false, and keep it only if the full suite passes with it three times in a row.
export default mergeConfig(viteConfig, defineConfig({
  test: {
    pool: 'threads',
    maxWorkers: 2,
  },
}));
