# Architecture decision records

Format and process: [ADR-0001](./0001-record-architecture-decisions.md). Copy [template.md](./template.md) for a new record.

Each ADR lists, under its status, the ADRs it **assumes** (relies on being accepted) and the
ADRs it **supersedes**. Follow those links to trace how decisions evolved.

| ADR                                             | Decision                                                                    | Status   | Assumes                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------- |
| [0001](./0001-record-architecture-decisions.md) | Record architecture decisions                                               | Accepted | -                                                                                 |
| [0002](./0002-monorepo-npm-workspaces.md)       | Monorepo with npm workspaces separating library and demo                    | Accepted | -                                                                                 |
| [0003](./0003-hand-tracking-runtime.md)         | Hand-tracking runtime: MediaPipe Tasks Vision HandLandmarker                | Accepted | -                                                                                 |
| [0004](./0004-tracker-adapter.md)               | Tracker adapter interface; MediaPipe as an optional-peer subpath            | Accepted | [0003](./0003-hand-tracking-runtime.md)                                           |
| [0005](./0005-gesture-recognition-approach.md)  | Gesture recognition by hand-relative features and hysteresis state machines | Accepted | [0003](./0003-hand-tracking-runtime.md)                                           |
| [0006](./0006-event-api-and-lifecycle.md)       | Instance-based API with explicit lifecycle and a typed event emitter        | Accepted | [0004](./0004-tracker-adapter.md)                                                 |
| [0007](./0007-coordinates-and-handedness.md)    | Normalized, mirrored coordinates and real-world handedness                  | Accepted | [0003](./0003-hand-tracking-runtime.md)                                           |
| [0008](./0008-build-tooling.md)                 | Build with tsdown to ESM only, with bundled type declarations               | Accepted | [0002](./0002-monorepo-npm-workspaces.md), [0004](./0004-tracker-adapter.md)      |
| [0009](./0009-testing-strategy.md)              | Vitest with recorded landmark fixtures                                      | Accepted | [0004](./0004-tracker-adapter.md), [0005](./0005-gesture-recognition-approach.md) |
| [0010](./0010-versioning-and-release.md)        | Semver with Changesets; publish from CI with provenance                     | Accepted | [0002](./0002-monorepo-npm-workspaces.md), [0008](./0008-build-tooling.md)        |
| [0011](./0011-model-asset-loading.md)           | Model and WASM asset loading: CDN by default, self-hostable                 | Accepted | [0003](./0003-hand-tracking-runtime.md), [0004](./0004-tracker-adapter.md)        |
| [0012](./0012-demo-app-stack.md)                | Demo app: Vite + vanilla TypeScript, consuming the package by name          | Accepted | [0002](./0002-monorepo-npm-workspaces.md)                                         |
| [0013](./0013-language-and-code-quality.md)     | TypeScript strict, ESLint and Prettier                                      | Accepted | [0002](./0002-monorepo-npm-workspaces.md)                                         |
