# ADR-0008: Build with tsdown to ESM only, with bundled type declarations

- Status: Accepted
- Assumes: [ADR-0002](./0002-monorepo-npm-workspaces.md), [ADR-0004](./0004-tracker-adapter.md)
- Supersedes: none
- Date: 2026-12-05

## Context

The package must import cleanly in modern bundlers (Vite, webpack, Next.js) and plain
`<script type=module>`, with correct types in modern TypeScript `moduleResolution` modes
(`bundler`, `node16`/`nodenext`). It is a browser library that needs a camera, so almost all
consumers go through an ESM-aware bundler, and Node 20.19+ can `require()` ESM anyway.

## Decision

- **tsdown** (Rolldown-based library bundler, successor to tsup) builds `src/index.ts`,
  `src/mediapipe/index.ts`, `src/debug/index.ts` to **ESM only**: `.js` + `.d.ts`,
  sourcemaps, target ES2022, peer deps external.
- `package.json`: `"type": "module"`, an `exports` map with `types` first then `default` for
  each entry point, a top-level `types` fallback, `"sideEffects": false`,
  `"files": ["dist", "README.md", "LICENSE"]`. No `main`/`require` fields.
- `isolatedDeclarations` in tsconfig for fast, reliable declaration output.
- Every release is validated with **publint** and **@arethetypeswrong/cli**
  (`--profile esm-only`).

## Alternatives considered

- **Dual ESM + CJS**: supports `require()` consumers (older Jest setups, legacy SSR tooling),
  but doubles the build, complicates `exports`, and risks the dual-package hazard. Rejected for
  now (Lior, 2026-12-05); can be added later as a non-breaking change.
- **tsup**: popular, but in maintenance mode; its authors point to tsdown.
- **Vite library mode** + `vite-plugin-dts`: fine, but more config for multi-entry output.
- **tsc only**: no bundling; more manual.

## Consequences

- Simpler package and build. CommonJS-only consumers must use dynamic `import()` or Node's
  `require(esm)` support.
- Requires Node >= 22.14 (24 recommended) and npm >= 11 for development.
