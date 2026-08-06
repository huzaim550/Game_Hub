import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const r = (p: string) => resolve(import.meta.dirname, p);

export default defineConfig({
  resolve: {
    alias: {
      '@core': r('src/core'),
      '@games': r('src/games'),
      '@shared': r('shared'),
      '@styles': r('src/styles'),
    },
  },
  test: {
    // Everything under test here is pure logic — generators, simulators, the
    // save migration. Rendering is verified by the Playwright smoke run instead.
    environment: 'node',
    include: ['src/**/*.test.ts', 'shared/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
