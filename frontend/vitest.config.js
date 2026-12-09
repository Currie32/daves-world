import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';

// vite.config.js stays untouched (the main checkout has local edits to it). Threads and two workers use much less memory than the
// default forks, one per core less one. Test files that need forks (WASM, workers, global state) would go in test.poolMatchGlobs.
// isolate: false was tried (step w1, docs/CHECKS.md): it passes but uses about 40% more memory than this, so it is left off.
export default mergeConfig(viteConfig, defineConfig({
  test: {
    pool: 'threads',
    maxWorkers: 2,
  },
}));
