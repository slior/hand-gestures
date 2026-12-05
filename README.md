# Handler

Browser hand-gesture recognition as a small, reusable TypeScript library, plus demo apps
built on top of it. Background on how gestures are derived from hand landmarks:
[docs/research/gesture-heuristics.md](docs/research/gesture-heuristics.md).

Repository: [github.com/slior/hand-gestures](https://github.com/slior/hand-gestures).

**Status:** the library is feature complete for `0.1.0` (milestones M0 to M6 in
[docs/plan-library.md](docs/plan-library.md)) and not published to npm yet. The demo is a
gesture playground with a debug overlay, live tuning and an example custom gesture. Library
usage and API: [packages/hand-gestures/README.md](packages/hand-gestures/README.md).
Configuration reference: [docs/configuration.md](docs/configuration.md).

## Layout

| Path                                               | What                                   | Published        |
| -------------------------------------------------- | -------------------------------------- | ---------------- |
| [`packages/hand-gestures`](packages/hand-gestures) | The library, `hand-gestures`           | Yes (npm, later) |
| [`apps/demo`](apps/demo)                           | Gesture playground, then a drawing app | No (private)     |
| [`docs/architecture.md`](docs/architecture.md)     | Architecture                           |                  |
| [`docs/plan-library.md`](docs/plan-library.md)     | Library implementation plan            |                  |
| [`docs/plan-demo.md`](docs/plan-demo.md)           | Demo implementation plan               |                  |
| [`docs/adrs`](docs/adrs/README.md)                 | Architecture decision records          |                  |

## Development

Requires Node 22.14+ (24 recommended; run `nvm use`, see `.nvmrc`) and npm 11+.

```sh
npm install
npm run dev          # demo at http://localhost:5173
npm run build:lib    # build the library to packages/hand-gestures/dist
npm test             # unit tests
npm run lint
npm run changeset    # describe a library change for the next release
```

## Key decisions

- Hand tracking: MediaPipe Tasks Vision `HandLandmarker` ([ADR-0003](docs/adrs/0003-hand-tracking-runtime.md)).
- Build: tsdown, **ESM only** ([ADR-0008](docs/adrs/0008-build-tooling.md)).
- Tests: Vitest with recorded landmark fixtures ([ADR-0009](docs/adrs/0009-testing-strategy.md)).
- Package name `hand-gestures`, MIT license. Not published to npm yet ([ADR-0010](docs/adrs/0010-versioning-and-release.md)).
- Demo: Vite + plain TypeScript ([ADR-0012](docs/adrs/0012-demo-app-stack.md)).
- v1 gesture set: see [architecture section 6](docs/architecture.md#6-gesture-catalog-v1).

## Releasing (on hold)

Publishing waits for Lior's go-ahead ([ADR-0010](docs/adrs/0010-versioning-and-release.md)).
The pending changesets in `.changeset/` add up to `0.1.0`. When it is time:

1. `npm run version-packages` bumps the version and writes `CHANGELOG.md`; commit that.
2. Publish from CI with `npm run release` (build, package checks, `changeset publish`).
