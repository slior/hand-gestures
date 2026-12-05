# Architecture decision records

Format and process: [ADR-0001](./0001-record-architecture-decisions.md). Copy [template.md](./template.md) for a new record.

| ADR                                             | Decision                                                                    | Status   |
| ----------------------------------------------- | --------------------------------------------------------------------------- | -------- |
| [0001](./0001-record-architecture-decisions.md) | Record architecture decisions                                               | Accepted |
| [0002](./0002-monorepo-npm-workspaces.md)       | Monorepo with npm workspaces separating library and demo                    | Accepted |
| [0003](./0003-hand-tracking-runtime.md)         | Hand-tracking runtime: MediaPipe Tasks Vision HandLandmarker                | Proposed |
| [0004](./0004-tracker-adapter.md)               | Tracker adapter interface; MediaPipe as an optional-peer subpath            | Proposed |
| [0005](./0005-gesture-recognition-approach.md)  | Gesture recognition by hand-relative features and hysteresis state machines | Proposed |
| [0006](./0006-event-api-and-lifecycle.md)       | Instance-based API with explicit lifecycle and a typed event emitter        | Proposed |
| [0007](./0007-coordinates-and-handedness.md)    | Normalized, mirrored coordinates and real-world handedness                  | Proposed |
| [0008](./0008-build-tooling.md)                 | Build with tsdown to dual ESM + CJS with bundled type declarations          | Proposed |
| [0009](./0009-testing-strategy.md)              | Vitest with recorded landmark fixtures                                      | Proposed |
| [0010](./0010-versioning-and-release.md)        | Semver with Changesets; publish from CI with provenance                     | Proposed |
| [0011](./0011-model-asset-loading.md)           | Model and WASM asset loading: CDN by default, self-hostable                 | Proposed |
| [0012](./0012-demo-app-stack.md)                | Demo app: Vite + vanilla TypeScript, consuming the package by name          | Proposed |
| [0013](./0013-language-and-code-quality.md)     | TypeScript strict, ESLint and Prettier                                      | Proposed |
