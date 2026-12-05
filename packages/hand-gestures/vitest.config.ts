import { defineConfig } from 'vitest/config';

// See docs/adrs/0009-testing-strategy.md
export default defineConfig({
  test: {
    // Gesture logic is pure and runs in node; DOM-touching code opts into jsdom per file
    // with a `// @vitest-environment jsdom` comment.
    environment: 'node',
    include: ['test/**/*.test.ts'],
    coverage: { provider: 'v8', include: ['src/**'] },
  },
});
