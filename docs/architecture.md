# Architecture

Status: draft for review (scaffolding phase). Decisions referenced here are recorded in
[`docs/adrs`](./adrs/README.md); several are **Proposed** until Lior confirms them.

## 1. Goals

- A small, reusable, framework-agnostic browser library that recognizes hand gestures from a
  webcam and emits typed events.
- Explicit lifecycle: nothing happens (no camera, no model download) until the app calls
  `start()`; `stop()` releases the camera and the model.
- Gestures for one hand and two hands: presence, poses, pinch, one- and two-finger tracking,
  two-hand zoom/rotate/pan, later swipe, snap, flick.
- Easy to import into any app: ESM + CJS, full TypeScript types, tree-shakable, no globals,
  no DOM assumptions in the core.
- Extensible: apps can add their own recognizers.

Non-goals (for now): body/face tracking, sign-language recognition, ML training, server-side
processing, rendering any UI other than an optional debug overlay.

## 2. Repository layout

```
Handler/
├── packages/
│   └── handler/            # the published library ("handler-gestures", working name)
│       ├── src/
│       │   ├── index.ts        # core: createHandler, types, recognizers, emitter
│       │   ├── mediapipe/      # subpath "handler-gestures/mediapipe": tracker adapter
│       │   └── debug/          # subpath "handler-gestures/debug": overlay renderer
│       └── test/               # unit tests + recorded landmark fixtures
├── apps/
│   └── demo/               # private Vite app; consumes the library by package name only
├── docs/
│   ├── architecture.md     # this file
│   ├── plan-library.md     # implementation plan for the library
│   ├── plan-demo.md        # implementation plan for the demo
│   ├── adrs/               # architecture decision records
│   └── research/           # notes on the reference repo
└── .changeset/             # release notes and version bumps for the library
```

The boundary rule: **`apps/*` may import only the package's public exports**
(`handler-gestures`, `handler-gestures/mediapipe`, `handler-gestures/debug`), never a
relative path into `packages/`. This keeps the demo honest as a consumer. (ADR-0002)

## 3. Runtime pipeline

```
 getUserMedia ─► <video> ─► Scheduler ─► Tracker ─► Normalizer ─► HandIdentity ─► Smoother
                             (rVFC/rAF)  (adapter)  (mirror,      (stable ids     (One Euro
                                                     handedness,   across          per
                                                     hand scale)   frames)         landmark)
                                                                                      │
                                                                                      ▼
   app listeners ◄── Emitter ◄── Recognizers (state machines) ◄── Features (per hand + pair)
```

| Stage                 | Responsibility                                                                                                                                                                             | Notes                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **Video source**      | Open the camera (or use a `<video>`/`MediaStream` the app passes in).                                                                                                                      | App can supply its own element; library never queries the DOM by id.                                  |
| **Scheduler**         | Pull a frame when a new video frame exists, at most `maxFps`, and never queue work while the previous inference is still running.                                                          | `requestVideoFrameCallback` with `requestAnimationFrame` fallback; pauses when the tab is hidden.     |
| **Tracker** (adapter) | Turn a frame into raw hands: 21 landmarks (normalized image coords + world coords), handedness, score.                                                                                     | Interface `HandTracker`; default implementation uses MediaPipe `HandLandmarker` (ADR-0003, ADR-0004). |
| **Normalizer**        | Put every hand into the library coordinate system (section 4); fix handedness for mirroring; compute hand scale (palm width).                                                              | All thresholds downstream are in hand-scale units, never pixels.                                      |
| **HandIdentity**      | Assign stable `hand.id` across frames by nearest-wrist matching with handedness as a tie-breaker; small grace period before declaring a hand lost.                                         | Fixes the reference repo's "keyed by handedness" problem.                                             |
| **Smoother**          | One Euro filter per landmark coordinate.                                                                                                                                                   | Tunable `minCutoff`/`beta`; raw values remain available.                                              |
| **Features**          | Derived, cached per frame: finger extended/curled, finger tip positions, pinch ratio (thumb-index distance / hand scale), palm center, velocity; for two hands: distance, angle, midpoint. | Pure functions, unit tested.                                                                          |
| **Recognizers**       | One small state machine per gesture: `idle → candidate → active → idle`, with enter/exit thresholds (hysteresis) and min-duration debounce. Emit start/move/end or one-shot events.        | Pure, deterministic given frames + timestamps; testable by replaying fixtures (ADR-0005).             |
| **Emitter**           | Typed `on/off/once`, returns an unsubscribe function; also async iterator later.                                                                                                           | Zero dependencies (ADR-0006).                                                                         |

Threading: v1 runs inference on the main thread (MediaPipe uses GPU/WASM, typically a few ms
per frame). Moving the tracker into a Web Worker is designed for by the adapter boundary but
deferred (ADR-0004).

## 4. Coordinate system and handedness (ADR-0007)

- Positions are **normalized to the displayed video**: `x` and `y` in `[0, 1]`, origin top
  left, `y` down. `z` is relative depth (smaller is closer to the camera), scaled like `x`.
- **Mirrored by default** (`mirror: true`), matching what users see in a selfie view: moving
  your right hand to the right moves `x` up.
- `handedness` is the **user's real hand** (`'left' | 'right'`), regardless of mirroring.
- Helper `toElement(point, element, { fit: 'cover' | 'contain' })` maps a normalized point to
  CSS pixels of any element, accounting for object-fit cropping. Apps never deal with video
  resolution.

## 5. Public API (target shape)

```ts
import { createHandler, defineRecognizer } from 'handler-gestures';
import { createMediaPipeTracker } from 'handler-gestures/mediapipe';

const handler = createHandler({
  tracker: createMediaPipeTracker({
    numHands: 2,
    delegate: 'GPU' /* , modelAssetPath, wasmBaseUrl */,
  }),
  video: myVideoElement, // optional; otherwise the library creates a hidden one
  mirror: true,
  maxFps: 30,
  gestures: { pinch: { enter: 0.25, exit: 0.4 } }, // per-recognizer options, all optional
});

const off = handler.on('pinchmove', (e) => {
  /* e.position, e.hand, e.timestamp */
});
await handler.start();
handler.stop(); // releases camera + model; start() again is allowed
handler.dispose(); // final
```

Lifecycle states: `idle → starting → running ⇄ paused → stopped`. Errors (permission denied,
no camera, model load failure, unsupported browser) are emitted as `error` events with a typed
`code` and also reject the `start()` promise. The library never calls `alert` or logs per frame.

## 6. Gesture catalog (v1 proposal)

| Event(s)                                            | Hands | Meaning                                                        | Payload highlights                                                             |
| --------------------------------------------------- | ----- | -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `handenter` / `handleave`                           | 1     | A hand appears or disappears.                                  | `hand.id`, `handedness`                                                        |
| `frame`                                             | any   | Every processed frame (escape hatch).                          | all hands, landmarks, features                                                 |
| `posechange`                                        | 1     | Static hand shape changed.                                     | `pose`: `open`, `fist`, `point`, `two-finger`, `pinch`, `thumbs-up`, `unknown` |
| `pointerstart` / `pointermove` / `pointerend`       | 1     | One-finger tracking: index extended, others curled.            | `position` (index tip, smoothed), `velocity`                                   |
| `twofingerstart` / `twofingermove` / `twofingerend` | 1     | Two-finger tracking: index + middle extended.                  | both tips, midpoint, spread                                                    |
| `pinchstart` / `pinchmove` / `pinchend`             | 1     | Thumb and index tips together.                                 | pinch point, `strength`                                                        |
| `pinchtap`                                          | 1     | Short pinch and release (an "air click").                      | position                                                                       |
| `zoomstart` / `zoom` / `zoomend`                    | 2     | Both hands pinching; spread apart / together.                  | `scale` (relative to start), `rotation` (radians), `center`, `pan`             |
| `swipe` (v1.1)                                      | 1     | Fast open-palm movement.                                       | `direction`, `velocity`                                                        |
| `snap`, `flick` (later)                             | 1     | Ideas from solar-hands, rebuilt with hand-relative thresholds. | position, direction                                                            |

Every event carries `timestamp` and a read-only snapshot of the involved hand(s).
Exclusivity: pinch suppresses pointer for the same hand; two-hand zoom suppresses single-hand
pinch events for both hands while active (configurable).

## 7. Packaging and distribution (ADR-0008, ADR-0010, ADR-0011)

- `type: module`, dual **ESM (`.mjs`) + CJS (`.cjs`)** with matching `.d.mts`/`.d.cts`, via an
  `exports` map with three entry points: `.`, `./mediapipe`, `./debug`.
- `sideEffects: false`, no top-level side effects, no polyfills.
- `@mediapipe/tasks-vision` is an **optional peer dependency** (only needed with the
  `./mediapipe` subpath), so apps control its version and the core has zero runtime deps.
- Model and WASM files: default to the public CDN URLs matching the installed peer version;
  `modelAssetPath` and `wasmBaseUrl` let apps self-host for offline use, strict CSP or privacy.
- Package checks before every release: `publint` and `@arethetypeswrong/cli`.
- Versioning with Changesets, semver, `0.x` until the API settles. Publish from CI with npm
  provenance.

## 8. Privacy and permissions

All inference runs on-device. Video frames never leave the browser; the only network traffic
is downloading the model and WASM files (configurable). Camera access needs a secure context
(HTTPS or localhost) and a user permission prompt, which `start()` triggers.

## 9. Browser support

Current Chrome, Edge, Firefox and Safari (desktop; mobile is best effort). Requires
WebAssembly and `getUserMedia`; uses WebGL2 for the GPU delegate and falls back to CPU.
