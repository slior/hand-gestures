import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The demo consumes the library exactly as an external app would (by package name).
// In dev we alias the package to its TypeScript source so edits hot-reload without a
// rebuild; `vite build` uses the same alias. Run `npm run build:lib` and drop the alias to
// test against the published dist output. See docs/plan-demo.md.
const lib = (p: string) =>
  fileURLToPath(new URL(`../../packages/handler/src/${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^handler-gestures\/mediapipe$/, replacement: lib('mediapipe/index.ts') },
      { find: /^handler-gestures\/debug$/, replacement: lib('debug/index.ts') },
      { find: /^handler-gestures$/, replacement: lib('index.ts') },
    ],
  },
  server: { port: 5173 },
});
