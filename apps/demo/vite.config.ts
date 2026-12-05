import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The demo consumes the library exactly as an external app would (by package name).
// In dev we alias the package to its TypeScript source so edits hot-reload without a
// rebuild; `vite build` uses the same alias. See docs/plan-demo.md.
const lib = (p: string) =>
  fileURLToPath(new URL(`../../packages/hand-gestures/src/${p}`, import.meta.url));

// `npm run build:dist` sets DEMO_USE_DIST to build against the library's dist output instead,
// through its package.json exports, as an installed copy would be used (ADR-0012).
const useDist = Boolean(process.env['DEMO_USE_DIST']);

export default defineConfig({
  resolve: {
    alias: useDist
      ? []
      : [
          { find: /^hand-gestures\/mediapipe$/, replacement: lib('mediapipe/index.ts') },
          { find: /^hand-gestures\/debug$/, replacement: lib('debug/index.ts') },
          { find: /^hand-gestures$/, replacement: lib('index.ts') },
        ],
  },
  server: { port: 5173 },
  // Three pages: the gesture playground (index.html), the drawing app (draw.html) and
  // Shaper (shaper.html).
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        draw: fileURLToPath(new URL('draw.html', import.meta.url)),
        shaper: fileURLToPath(new URL('shaper.html', import.meta.url)),
      },
    },
  },
});
