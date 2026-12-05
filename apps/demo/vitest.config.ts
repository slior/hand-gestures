import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests for the demo's pure logic (drawing model, view math, dwell, recorder, Shaper).
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^hand-gestures$/,
        replacement: fileURLToPath(
          new URL('../../packages/hand-gestures/src/index.ts', import.meta.url),
        ),
      },
    ],
  },
  test: { include: ['test/**/*.test.ts'] },
});
