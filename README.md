# Gesture Handler

Browser hand-gesture recognition as a small, reusable TypeScript library, plus demo apps
built on top of it. Background on how gestures are derived from hand landmarks:
[docs/research/gesture-heuristics.md](docs/research/gesture-heuristics.md).

The demo app has a gesture playground (debug overlay, live tuning, an example custom gesture)
and an air-drawing app. Library usage and API:
[packages/hand-gestures/README.md](packages/hand-gestures/README.md). Configuration reference: [docs/configuration.md](docs/configuration.md).

## Layout

| Path                                               | What                               | Package |
| -------------------------------------------------- | ---------------------------------- | ------- |
| [`packages/hand-gestures`](packages/hand-gestures) | The library, `hand-gestures`       | npm     |
| [`apps/demo`](apps/demo)                           | Gesture playground and drawing app | Private |
| [`docs/architecture.md`](docs/architecture.md)     | Architecture                       |         |
| [`docs/adrs`](docs/adrs/README.md)                 | Architecture decision records      |         |

## Development

Requires Node 22.14+ (24 recommended; run `nvm use`, see `.nvmrc`) and npm 11+.

```sh
npm install
npm run dev          # demo at http://localhost:5173
npm run build:lib    # build the library to packages/hand-gestures/dist
npm test             # unit tests
npm run lint
```

## Key decisions

- Hand tracking: MediaPipe Tasks Vision `HandLandmarker` ([ADR-0003](docs/adrs/0003-hand-tracking-runtime.md)).
- Build: tsdown, **ESM only** ([ADR-0008](docs/adrs/0008-build-tooling.md)).
- Tests: Vitest with recorded landmark fixtures ([ADR-0009](docs/adrs/0009-testing-strategy.md)).
- Package name `hand-gestures`, MIT license ([ADR-0010](docs/adrs/0010-versioning-and-release.md)).
- Demo: Vite + plain TypeScript ([ADR-0012](docs/adrs/0012-demo-app-stack.md)).
- v1 gesture set: see [architecture section 6](docs/architecture.md#6-gesture-catalog-v1).
