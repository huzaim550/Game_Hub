import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { partials } from './tools/vite-plugin-partials.ts';

const r = (p: string) => resolve(import.meta.dirname, p);

/**
 * Every page is its own document (MPA). This is what guarantees the hub ships
 * zero Phaser: `index.html` has no path to the game entries at all, so it is
 * structurally impossible for the engine to leak into it.
 */
const pages = {
  hub: r('index.html'),
  'arrow-escape': r('games/arrow-escape/index.html'),
  'arrow-exit': r('games/arrow-exit/index.html'),
  'memory-match': r('games/memory-match/index.html'),
  'stack-tower': r('games/stack-tower/index.html'),
  'neon-runner': r('games/neon-runner/index.html'),
  'stick-archer': r('games/stick-archer/index.html'),
  settings: r('settings/index.html'),
};

export default defineConfig({
  appType: 'mpa',

  plugins: [partials()],

  resolve: {
    alias: {
      '@core': r('src/core'),
      '@games': r('src/games'),
      '@shared': r('shared'),
      '@styles': r('src/styles'),
    },
  },

  build: {
    target: 'es2020',
    // Inline anything under 4kB (our SVG icons) to save round trips.
    assetsInlineLimit: 4096,
    // The Phaser chunk is ~1.4 MB raw / ~358 kB gzipped and is deliberately
    // isolated, dynamically imported, and shared across every game page. The
    // generic "chunk > 500 kB" warning has nothing useful to say about it.
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: pages,
      output: {
        manualChunks(id) {
          // ONLY force the engine into its own chunk, and let the import graph
          // decide everything else.
          //
          // Grouping all of src/core/* into one "core" chunk looked tidy but was
          // actively harmful: core/phaser/launch.ts lives there and imports
          // Phaser, so the hub — which only wants core/save — transitively
          // pulled in the whole engine. Chunks are reachability, not folders.
          if (id.includes('node_modules/phaser')) return 'phaser';
          return undefined;
        },
      },
    },
  },

  server: {
    port: 5173,
    // Makes wsUrl() identical in dev and prod: the browser always talks to its
    // own origin, and in dev Vite forwards the upgrade to the Node server.
    proxy: {
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
