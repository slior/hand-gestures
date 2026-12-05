# hand-gestures

Hand-gesture recognition for the browser, for any framework. Start it on the webcam, then
subscribe to typed events: pinch, air-click, one-finger pointer, two-finger tracking,
two-hand zoom and rotate, hand poses, and your own gestures.

- Runs on the device: video never leaves the browser.
- Hand tracking by [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker),
  loaded only when you call `start()`.
- Stable events: hysteresis and debouncing, so gestures do not flicker at the threshold, and
  every gesture that starts also ends.
- Resolution-independent thresholds, mirrored selfie coordinates, real left/right hands.
- ESM only, fully typed, no runtime dependencies besides the optional MediaPipe peer.

> Status: `0.x`. The API may still change between minor versions.

## Install

```sh
npm install hand-gestures @mediapipe/tasks-vision
```

`@mediapipe/tasks-vision` (`^1.3.0`) is a peer dependency, so your app controls its version.
It is only needed for `hand-gestures/mediapipe`.

## Quick start

```ts
import { createHandler } from 'hand-gestures';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';

const handler = createHandler({ tracker: createMediaPipeTracker() });

handler.on('pinchstart', (e) => console.log('pinch at', e.position, e.hand.handedness));
handler.on('pinchmove', (e) => draw(e.position));
handler.on('pinchtap', (e) => click(e.position));
handler.on('zoom', (e) => setTransform(e.scale, e.rotation, e.pan));
handler.on('error', (e) => console.warn(e.error.code, e.error.message));

button.onclick = () => handler.start(); // asks for camera permission, loads the model
// later
handler.stop(); // releases the camera and the model; start() works again
```

Call `start()` from a user action (a click), and serve the page over HTTPS or from
`localhost`: browsers only allow the camera in a secure context.

### Show the camera and map positions to the screen

Positions are normalized to the video frame (`0`..`1`, origin top left) and mirrored like a
selfie view. To show the preview, pass your own empty video element; the library attaches the
camera to it. Mirror it with CSS to match:

```html
<video id="video" muted playsinline style="transform: scaleX(-1)"></video>
```

```ts
import { createHandler, toElement } from 'hand-gestures';

const video = document.querySelector('video')!;
const handler = createHandler({ tracker: createMediaPipeTracker(), video });

handler.on('pointermove', (e) => {
  const { x, y } = toElement(e.position, video); // CSS pixels, honors object-fit
  cursor.style.translate = `${x}px ${y}px`;
});
```

### Debug overlay

```ts
import { createDebugOverlay } from 'hand-gestures/debug';

createDebugOverlay(handler, canvas); // a canvas laid over the video, same CSS box
```

Draws landmarks, hand ids, handedness, pose and active gestures. Only for development; the
core never imports it.

## Events

Every event has `timestamp` (ms, same clock as `performance.now()`). Hand events have `hand`:
`id` (stable while in view), `handedness` (`'left' | 'right'`, the user's real hand),
`landmarks` (21 points), `score` and `features`.

| Event                                               | When                                               | Payload                                                 |
| --------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| `handenter` / `handleave`                           | A hand appears / disappears.                       | `hand`                                                  |
| `posechange`                                        | A hand's stable shape changed.                     | `pose`, `previous`                                      |
| `pinchstart` / `pinchmove` / `pinchend`             | Thumb and index tips together.                     | `position` (between the tips), `delta`, `strength` 0..1 |
| `pinchtap`                                          | Short pinch without much movement: an "air click". | `position`, `duration`                                  |
| `pointerstart` / `pointermove` / `pointerend`       | Index finger pointing, other fingers curled.       | `position` (index tip), `delta`, `velocity`             |
| `twofingerstart` / `twofingermove` / `twofingerend` | Index and middle fingers extended.                 | `positions`, `center`, `delta`, `spread`                |
| `zoomstart` / `zoom` / `zoomend`                    | Both hands pinch and move.                         | `hands`, `scale`, `rotation` (radians), `center`, `pan` |
| `frame`                                             | Every processed frame.                             | `frame.hands`, `frame.pair`                             |
| `statuschange`                                      | The lifecycle status changed (see below).          | `status`, `previous`                                    |
| `error`                                             | Something failed.                                  | `error` (a `HandlerError` with a `code`)                |

Poses: `open`, `fist`, `point`, `two-finger`, `pinch`, `thumbs-up`, `unknown`.

Guarantees:

- Every `...start` is followed by exactly one `...end`. `end` events carry `duration` and
  `cancelled`: `true` when the hand was lost, the handler stopped, the gesture was turned off,
  or another gesture took over.
- Gesture events of a frame come after its `handenter`, before its `handleave`, and before
  its `frame` event.
- A pinch suppresses the pointer on the same hand; a two-hand zoom suppresses one-hand pinch
  events of both hands (a hand that was pinching must release before it pinches alone again).

`on()` returns an unsubscribe function; `once()` and `off()` are there too. Listeners that
throw are reported (`reportError`, or your `onListenerError`) and never stop the loop.

## Lifecycle

`createHandler()` does nothing until `start()`: no camera, no download. Status goes
`idle → starting → running ⇄ paused → stopped`, and `disposed` at the end.

| Method                 | Effect                                                                           |
| ---------------------- | -------------------------------------------------------------------------------- |
| `start()`              | Opens the camera, loads the model, runs. Rejects with a `HandlerError`.          |
| `pause()` / `resume()` | Skips processing, keeps the camera and model. Automatic while the tab is hidden. |
| `stop()`               | Ends gestures and hands, releases the camera and model. `start()` works again.   |
| `dispose()`            | Stops and removes all listeners; the instance cannot be used afterwards.         |

## Options

Distances are in **hand-scale units** (divided by the wrist-to-middle-knuckle length) or
**normalized units** (fractions of the frame), so the same values work at any resolution and
distance. Invalid values throw a `HandlerError` with code `invalid-options` right away.

### `createHandler(options)`

| Option            | Default        | What it does                                                                                        |
| ----------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| `tracker`         | required       | Hand tracker, e.g. `createMediaPipeTracker()`.                                                      |
| `video`           | hidden element | Video element (with or without a source) or a `MediaStream`.                                        |
| `camera`          | front, 720p    | `MediaTrackConstraints` used when the library opens the camera.                                     |
| `mirror`          | `true`         | Selfie coordinates. Set `false` for a rear camera.                                                  |
| `maxFps`          | `30`           | Most frames processed per second.                                                                   |
| `autoPause`       | `true`         | Pause while the page is hidden.                                                                     |
| `smoothing`       | on             | `{ minCutoff: 1.5, beta: 10 }`. Lower `minCutoff`: steadier. Higher `beta`: less lag. `false`: off. |
| `handLossGraceMs` | `150`          | How long a hand may vanish before `handleave`.                                                      |
| `gestures`        | all on         | Gesture sensitivity, see below.                                                                     |
| `onListenerError` | `reportError`  | Called when a listener throws.                                                                      |

Advanced, rarely needed: `maxMatchDistance` (`0.25`), `handednessSwitchFrames` (`5`),
`smoothing.derivativeCutoff` (`1`), `scheduler`.

### `gestures`: sensitivity

Changeable while running: `handler.setGestureOptions({ pinch: { enter: 0.3 } })` merges into
the current options (read them back from `handler.gestureOptions`). Turning a gesture off
while it is active ends it with `cancelled: true`.

| Option                         | Default | What it does                                                                      |
| ------------------------------ | ------- | --------------------------------------------------------------------------------- |
| `pinch.enter`                  | `0.25`  | Tip distance (hand scale) that starts a pinch. Higher starts pinches earlier.     |
| `pinch.exit`                   | `0.4`   | Distance that ends it; must be `>= enter`. The gap prevents flicker.              |
| `pinch.minDurationMs`          | `0`     | Wait before `pinchstart`, to ignore brief touches.                                |
| `pinch.tapMaxMs`               | `300`   | Longest pinch that still counts as `pinchtap`.                                    |
| `pinch.tapMaxMovement`         | `0.03`  | Most movement (normalized) during a `pinchtap`.                                   |
| `pose.stableMs`                | `80`    | How long a new pose must hold. Also delays pointer and two-finger starts.         |
| `fingers.extendedCurl`         | `0.4`   | Fingers count as extended below this curl (0 straight, 1 curled). Affects poses.  |
| `fingers.thumbMaxBend`         | `1.0`   | Thumb counts as extended below this joint bend, in radians (about 57°).           |
| `zoom.deadzone`                | `0.02`  | Movement (normalized) needed before `zoomstart`, so a steady pinch is not a zoom. |
| `pose`, `pinch`                | on      | `false` silences their events (detection still runs).                             |
| `pointer`, `twoFinger`, `zoom` | on      | `false` turns the gesture off. Without zoom, each hand pinches on its own.        |

### `createMediaPipeTracker(options)`

| Option                       | Default    | What it does                                                  |
| ---------------------------- | ---------- | ------------------------------------------------------------- |
| `numHands`                   | `2`        | Most hands to track. `1` is faster and ignores a second hand. |
| `delegate`                   | `'GPU'`    | `'GPU'` (WebGL) or `'CPU'` (WASM).                            |
| `cpuFallback`                | `true`     | Retry on the CPU if the GPU fails to start.                   |
| `minHandDetectionConfidence` | `0.5`      | Raise to ignore hand-like objects; lower for dim rooms.       |
| `minHandPresenceConfidence`  | `0.5`      | Same, for keeping a detected hand.                            |
| `minTrackingConfidence`      | `0.5`      | Same, for frame-to-frame tracking.                            |
| `modelAssetPath`             | Google CDN | URL of `hand_landmarker.task`.                                |
| `wasmBaseUrl`                | jsDelivr   | Folder URL of the MediaPipe WASM files.                       |

`tracker.activeDelegate` tells you which delegate actually started.

## Custom gestures

```ts
import { createHandler, defineRecognizer } from 'hand-gestures';
import type { Hand } from 'hand-gestures';

interface WaveEvents {
  wave: { timestamp: number; hand: Hand };
}

const wave = defineRecognizer<WaveEvents, { minSpeed?: number } | undefined>(
  'wave',
  (options = {}) => {
    const minSpeed = options.minSpeed ?? 1.5;
    return {
      update({ frame }, emit) {
        for (const hand of frame.hands) {
          if (Math.abs(hand.features?.palmVelocity.x ?? 0) > minSpeed) {
            emit('wave', { timestamp: frame.timestamp, hand });
          }
        }
      },
      reset(timestamp, emit) {
        // called by stop(): end anything still active
      },
    };
  },
);

const handler = createHandler({ tracker }).use(wave({ minSpeed: 2 }));
handler.on('wave', (e) => console.log('wave', e.hand.id)); // typed
```

`update` runs every frame after the built-in gestures. Its input also has `left`, the hands
that disappeared in that frame, so you can end their gestures. A recognizer that throws is
reported as an `error` with code `recognizer-failed`. `LowHysteresis` and `classifyPose` are
exported as building blocks, and `hand.features` has finger states, pinch distance, palm
center and velocities.

## Self-hosting the model and WASM files

By default the model comes from Google's CDN (about 7.8 MB, cached by the browser) and the
WASM files from jsDelivr, pinned to `@mediapipe/tasks-vision@1.3.0`
(`MEDIAPIPE_WASM_VERSION`). Self-host them for offline use, a strict Content Security Policy,
privacy, or **when your app installs a different `@mediapipe/tasks-vision` version** (the
WASM files must match the JavaScript version):

```sh
mkdir -p public/mediapipe
cp -r node_modules/@mediapipe/tasks-vision/wasm public/mediapipe/wasm
curl -L -o public/mediapipe/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
```

```ts
createMediaPipeTracker({
  wasmBaseUrl: '/mediapipe/wasm',
  modelAssetPath: '/mediapipe/hand_landmarker.task',
});
```

## Privacy

All processing happens in the browser. Video frames are never uploaded or stored. The only
network requests are the model and WASM downloads above, which you can self-host.

## Browser support

Current Chrome, Edge, Firefox and Safari on desktop; mobile browsers are best effort.
Requires WebAssembly, `getUserMedia` and a secure context (HTTPS or `localhost`). The GPU
delegate needs WebGL2; without it the tracker falls back to the CPU.

## Errors and troubleshooting

`start()` rejects with, and `error` events carry, a `HandlerError`. Check its `code`, for
example `isHandlerError(e, 'permission-denied')`:

| Code                | Meaning and fix                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `permission-denied` | The user or browser blocked the camera. Ask again from a click; check the site's permissions.          |
| `no-camera`         | No usable camera: none found, none matching `camera`, or it is in use by another app.                  |
| `unsupported`       | A required browser API is missing, or the page is not a secure context. Use HTTPS or `localhost`.      |
| `model-load-failed` | Model or WASM files did not load: network, CSP, or a MediaPipe version mismatch (set `wasmBaseUrl`).   |
| `tracker-failed`    | A frame failed to process. Reported; processing continues.                                             |
| `recognizer-failed` | A custom recognizer threw. Reported; processing continues.                                             |
| `invalid-options`   | An option is out of range. Thrown by `createHandler`, `createMediaPipeTracker` or `setGestureOptions`. |
| `invalid-state`     | A method was called after `dispose()`.                                                                 |

Other common issues:

- **Gestures feel too eager or too reluctant:** tune `gestures` (above), even live with
  `setGestureOptions`. Raise `pinch.enter` if pinches are hard to trigger; raise
  `fingers.extendedCurl` if pointing is not recognized.
- **The cursor jitters or lags:** lower `smoothing.minCutoff` for steadiness, raise `beta`
  for less lag.
- **Left and right look swapped:** the library mirrors by default. Mirror your preview
  (`transform: scaleX(-1)`), or pass `mirror: false` for a rear camera.
- **Positions are off when the video is cropped:** map them with `toElement(point, video)`,
  which honors `object-fit`.

## Contributing and issues

Source, demo app and architecture docs: [github.com/slior/hand-gestures](https://github.com/slior/hand-gestures).
Report bugs at [github.com/slior/hand-gestures/issues](https://github.com/slior/hand-gestures/issues).

## License

MIT
