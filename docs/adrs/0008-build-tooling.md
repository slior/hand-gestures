# ADR-0008: Build with tsdown to dual ESM + CJS with bundled type declarations

- Status: Proposed (needs Lior's confirmation)
- Date: 2026-12-05

## Context

The package must import cleanly in modern bundlers (Vite, webpack, Next.js), plain
`<script type=module>`, and legacy CommonJS toolchains/tests, with correct types in every
TypeScript `moduleResolution` mode.

## Decision

- **tsdown** (Rolldown-based library bundler, successor to tsup) builds `src/index.ts`,
  `src/mediapipe/index.ts`, `src/debug/index.ts` to `.mjs` + `.cjs` with `.d.mts` + `.d.cts`,
  sourcemaps, target ES2022, peer deps external.
- `package.json`: `"type": "module"`, an `exports` map with `import`/`require` conditions and
  `types` first in each, `main`/`module`/`types` fallbacks, `"sideEffects": false`,
  `"files": ["dist", ...]`.
- `isolatedDeclarations` in tsconfig for fast, reliable declaration output.
- Every release is validated with **publint** and **@arethetypeswrong/cli**.

## Alternatives considered

- **tsup**: popular, but in maintenance mode; its authors point to tsdown.
- **Vite library mode** + `vite-plugin-dts`: fine, but more config for multi-entry dual output.
- **tsc only**: no bundling, CJS output needs a second build; more manual.
- **ESM-only**: simpler and increasingly common in 2026; drops CJS consumers (older Jest
  setups, some SSR). Open question for Lior.

## Consequences

- Dual output risks the "dual package hazard"; acceptable because the core keeps no
  module-level state.
- Requires Node >= 20.19 for development.
