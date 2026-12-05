# Handler

Browser hand-gesture recognition as a small, reusable TypeScript library, plus demo apps
built on top of it. Inspired by the gesture ideas in
[liady/solar-hands](https://github.com/liady/solar-hands) (see
[research notes](docs/research/solar-hands-notes.md)); none of its solar-system demo is reused.

**Status:** scaffolding and planning. No library or demo code is implemented yet.

## Layout

| Path                                           | What                                           | Published        |
| ---------------------------------------------- | ---------------------------------------------- | ---------------- |
| [`packages/handler`](packages/handler)         | The library, `handler-gestures` (working name) | Yes (npm, later) |
| [`apps/demo`](apps/demo)                       | Gesture playground, then a drawing app         | No (private)     |
| [`docs/architecture.md`](docs/architecture.md) | Architecture                                   |                  |
| [`docs/plan-library.md`](docs/plan-library.md) | Library implementation plan                    |                  |
| [`docs/plan-demo.md`](docs/plan-demo.md)       | Demo implementation plan                       |                  |
| [`docs/adrs`](docs/adrs/README.md)             | Architecture decision records                  |                  |

## Development

Requires Node 20.19+ (24 recommended, see `.nvmrc`) and npm 11+ (npm 10 crashes on this workspace layout).

```sh
npm install
npm run dev          # demo at http://localhost:5173
npm run build:lib    # build the library to packages/handler/dist
npm test             # unit tests
npm run lint
npm run changeset    # describe a library change for the next release
```

## Open questions (before implementation)

1. Hand-tracking runtime (ADR-0003): MediaPipe Tasks Vision `HandLandmarker` proposed.
2. Build tool and module formats (ADR-0008): tsdown, dual ESM + CJS proposed.
3. Test framework (ADR-0009): Vitest with recorded fixtures proposed.
4. Package name, npm scope and license (`handler` is taken on npm; `handler-gestures` is a placeholder; MIT assumed).
5. Demo stack (ADR-0012): Vite + vanilla TypeScript proposed.
6. Gesture set for v1 (architecture section 6).
