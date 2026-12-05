import { defineConfig } from 'tsdown';

// See docs/adrs/0008-build-tooling.md
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    mediapipe: 'src/mediapipe/index.ts',
    debug: 'src/debug/index.ts',
  },
  format: ['esm', 'cjs'],
  fixedExtension: true, // .mjs / .cjs + .d.mts / .d.cts, independent of "type"
  dts: true,
  sourcemap: true,
  clean: true,
  platform: 'browser',
  target: 'es2022',
  // Never bundle the tracking runtime; consumers install it as a peer dependency.
  external: ['@mediapipe/tasks-vision'],
});
