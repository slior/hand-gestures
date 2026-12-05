# Implementation plan: library (`packages/hand-gestures`)

Status: M0 to M5 done; M6 (docs and release prep) in review. Read with [architecture.md](./architecture.md).
Each milestone ends in a working, tested state and a changeset.

## M0. Tooling ready

- Decisions confirmed: HandLandmarker, tsdown ESM-only, Vitest, `hand-gestures`, MIT
  ([ADR-0003](adrs/0003-hand-tracking-runtime.md), [ADR-0008](adrs/0008-build-tooling.md), [ADR-0009](adrs/0009-testing-strategy.md), [ADR-0012](adrs/0012-demo-app-stack.md)).
- `npm install` at the root; commit `package-lock.json`.
- Verify the empty build: `npm run build:lib` produces `dist/{index,mediapipe,debug}.{js,d.ts}`;
  `npm run check:package` passes publint and attw.
- CI (GitHub Actions, only once a remote exists): install, lint, typecheck, test, build,
  package checks, on Node 22 and 24.

**Done when:** CI-equivalent commands pass locally on an empty package.

## M1. Core types and plumbing (no ML yet)

- `src/types.ts`: `Landmark`, `Hand` (`id`, `handedness`, `landmarks`, `worldLandmarks`,
  `score`, `features`), `HandFrame`, `HandTracker` interface, event map, error codes.
- `src/emitter.ts`: typed `on/off/once` returning unsubscribe; listener errors are isolated
  and reported, never break the loop.
- `src/geometry.ts`: vector ops, distance (correct 3D), angles, landmark index constants
  (`WRIST`, `THUMB_TIP`, ...), finger chains.
- `src/testing/replay-tracker.ts`: a `HandTracker` that replays a recorded fixture with
  timestamps. Used by all later tests; consider exposing as `hand-gestures/testing`.

**Done when:** unit tests for emitter and geometry pass; replay tracker drives a fake loop.

## M2. Pipeline

- `createHandler(options)` with lifecycle `start/stop/pause/resume/dispose` and status.
- Video source: accept `HTMLVideoElement` or `MediaStream`, or open the camera with
  sensible constraints (`facingMode: 'user'`, 1280x720 ideal).
- Scheduler: `requestVideoFrameCallback` with rAF fallback; `maxFps`; skip while busy;
  auto-pause on `visibilitychange`.
- Normalizer: mirroring, handedness correction, hand scale (wrist to middle MCP, or palm width).
- HandIdentity: stable ids, grace period (for example 150 ms) before `handleave`.
- Smoother: One Euro filter, configurable, bypassable.
- Features: extended/curled per finger (angle-based, hand-scale relative), pinch ratio,
  palm center, tip velocities, two-hand pair features.

**Done when:** replaying fixtures yields stable ids and smooth landmarks; `handenter`,
`handleave` and `frame` events fire correctly in tests.

## M3. MediaPipe adapter (`src/mediapipe`)

- `createMediaPipeTracker(options)`: lazy `import('@mediapipe/tasks-vision')` inside
  `init()`, `FilesetResolver.forVisionTasks(wasmBaseUrl)`, `HandLandmarker.createFromOptions`
  with `runningMode: 'VIDEO'`, `numHands`, confidence thresholds, `delegate: 'GPU'` with CPU
  fallback on failure.
- Defaults: WASM from jsDelivr pinned to the installed peer version, model from Google's
  model storage (`hand_landmarker.task`); both overridable for self-hosting.
- Maps `HandLandmarkerResult` to the library's raw hand type; `dispose()` closes the task.
- Manual verification in the demo playground; automated test with a mocked module.

**Done when:** the demo shows live landmarks at 30 fps on a laptop webcam.

## M4. Recognizers, v1 set

Shared recognizer base: options with `enter`/`exit` thresholds, `minDurationMs`, per-hand
state, `reset()`. Each recognizer is a pure `update(frame) → events[]`.

1. `pose` → `posechange` (open, fist, point, two-finger, pinch, thumbs-up, unknown).
2. `pinch` → `pinchstart/move/end`, `pinchtap`.
3. `pointer` (one finger) → `pointerstart/move/end`.
4. `twoFinger` → `twofingerstart/move/end`.
5. `zoom` (two hands pinching) → `zoomstart/zoom/zoomend` with scale, rotation, center, pan.
6. Arbitration: pinch beats pointer on the same hand; zoom suppresses single-hand pinch.

Each recognizer gets fixture-based tests: positive sequences, near-misses, jitter at the
threshold (must not flicker), hand loss mid-gesture (must emit `...end`).

**Done when:** all v1 events pass fixture tests and feel stable in the demo playground.

## M5. Extensibility and debug overlay

- `defineRecognizer()` and `handler.use(recognizer)`; typed custom events via generics.
- `hand-gestures/debug`: `createDebugOverlay(handler, canvas)` draws landmarks, ids,
  current pose and active gestures. Not imported by the core.
- `toElement()` coordinate helper with `cover`/`contain`.

## M6. Docs and first release (`0.1.0`)

- Package README: install, quick start, event reference, options, self-hosting assets,
  privacy, browser support, troubleshooting (permissions, HTTPS).
- TSDoc on all exports; optional generated API reference (TypeDoc) later.
- Changeset for `0.1.0`; `npm run release` from CI only after Lior approves publishing (publishing is on hold for now).

## Later (v1.x)

`swipe`, `snap`, `flick`, `rotate` (finger wave); tracker in a Web Worker; async-iterator
API; calibration helper; GestureRecognizer-based adapter as an alternative.

## Risks

| Risk                                                           | Mitigation                                                                             |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Thresholds feel wrong for different people, distances, cameras | Hand-scale units, hysteresis, all thresholds configurable, a tuning panel in the demo. |
| Low frame rate on weak machines                                | `maxFps`, skip-while-busy, GPU delegate, lite model option.                            |
| MediaPipe API or asset URL changes                             | Adapter boundary; peer dependency; self-hosting options; pinned asset version.         |
| Tests that need a camera                                       | Recorded fixtures plus replay tracker; camera only for manual checks.                  |
