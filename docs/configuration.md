# Configuration and sensitivity

What a `hand-gestures` user can tune, why, and what is deliberately fixed. All distances are
in **hand-scale units** (divided by the wrist-to-middle-knuckle length) or **normalized
units** (fractions of the video frame), never pixels, so the same values work at any camera
resolution and distance ([ADR-0005](adrs/0005-gesture-recognition-approach.md),
[ADR-0007](adrs/0007-coordinates-and-handedness.md)).

Options are checked when they are passed: an out-of-range value throws a `HandlerError` with
code `invalid-options` from `createHandler`, `createMediaPipeTracker` or
`handler.setGestureOptions`.

## Gesture sensitivity: `gestures` (changeable at runtime)

Pass to `createHandler({ gestures })`, and change later with
`handler.setGestureOptions(update)`. Updates merge field by field
(`{ pinch: { enter: 0.2 } }` keeps the other pinch settings); `false` turns a gesture off and
ends it (`cancelled: true`) if active.

| Option                         | Default | Unit           | Effect                                                                                                                 |
| ------------------------------ | ------- | -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pinch.enter`                  | `0.25`  | hand scale     | Thumb-index tip distance that starts a pinch. Higher: pinches start earlier (more sensitive).                          |
| `pinch.exit`                   | `0.4`   | hand scale     | Distance that ends a pinch. Must be `>= enter`; the gap prevents flicker.                                              |
| `pinch.minDurationMs`          | `0`     | ms             | How long the distance must stay below `enter` before `pinchstart`. Filters brief accidental touches.                   |
| `pinch.tapMaxMs`               | `300`   | ms             | Longest pinch that still counts as a `pinchtap`.                                                                       |
| `pinch.tapMaxMovement`         | `0.03`  | normalized     | Most movement during a `pinchtap`.                                                                                     |
| `pose.stableMs`                | `80`    | ms             | How long a new pose must hold before `posechange`. Also delays `pointerstart` and `twofingerstart`.                    |
| `zoom.deadzone`                | `0.02`  | normalized     | How far either pinch point must move before `zoomstart`, so a steady two-hand pinch does not report jitter as zooming. |
| `fingers.extendedCurl`         | `0.4`   | curl, `0`..`1` | Index to pinky count as extended below this curl. Higher accepts more bent fingers. Affects every pose.                |
| `fingers.thumbMaxBend`         | `1.0`   | radians        | Thumb counts as extended below this total joint bend (about 57°). Affects `thumbs-up`, `fist`, `point` and others.     |
| `pose`, `pinch`                | on      | `false`        | Silences the events. Detection keeps running because other gestures build on it.                                       |
| `pointer`, `twoFinger`, `zoom` | on      | `false`        | Turns the gesture off. With `zoom: false`, two pinching hands each emit their own pinch events.                        |

## Smoothing: `smoothing` (fixed at creation)

One Euro filter on every landmark; the trade-off is jitter against lag, which really differs
between apps (drawing wants steady lines, games want speed). `false` turns it off.

| Option                        | Default | Effect                                                                |
| ----------------------------- | ------- | --------------------------------------------------------------------- |
| `minCutoff`                   | `1.5`   | Hz at rest. Lower: steadier when still, more lag.                     |
| `beta`                        | `10`    | How fast the cutoff rises with speed. Higher: less lag on fast moves. |
| `derivativeCutoff` (advanced) | `1`     | Smoothing of the speed estimate. Rarely worth changing.               |

## Detection: `createMediaPipeTracker` options (fixed at creation)

| Option                       | Default | Effect                                                                    |
| ---------------------------- | ------- | ------------------------------------------------------------------------- |
| `numHands`                   | `2`     | Use `1` for one-hand apps: faster, and no stray second hand.              |
| `minHandDetectionConfidence` | `0.5`   | Raise to ignore hand-like objects; lower for dim rooms or unusual angles. |
| `minHandPresenceConfidence`  | `0.5`   | Same trade-off for keeping a detected hand.                               |
| `minTrackingConfidence`      | `0.5`   | Same trade-off for frame-to-frame tracking.                               |
| `delegate`, `cpuFallback`    | GPU, on | Performance, not sensitivity.                                             |

## Timing and tracking: `createHandler` options (fixed at creation)

| Option                              | Default | Effect                                                                       |
| ----------------------------------- | ------- | ---------------------------------------------------------------------------- |
| `maxFps`                            | `30`    | Responsiveness against CPU and battery.                                      |
| `handLossGraceMs`                   | `150`   | How long a hand may vanish before `handleave` (and before its gestures end). |
| `mirror`                            | `true`  | Selfie view. Turn off for a rear camera.                                     |
| `maxMatchDistance` (advanced)       | `0.25`  | Largest palm jump between frames that is still the same hand.                |
| `handednessSwitchFrames` (advanced) | `5`     | Frames of the other label before a hand's handedness changes.                |

Advanced options are internals of hand identity and smoothing. They are kept for unusual
setups (very fast movement, low frame rates) but have no visible link to "sensitivity".

## Deliberately not configurable

- **How hand scale is measured and which landmarks form each finger.** Every other threshold
  is defined relative to these; changing them would silently shift all of them.
- **Event order and arbitration** (gesture ends before `handleave`, pinch over pointer, zoom
  over one-hand pinch). Apps rely on these guarantees.
- **Pixel thresholds.** Hand-scale units are what make settings portable across cameras.
- **Per-joint finger angles.** Two finger thresholds cover the practical variation between
  people and cameras; more knobs would be hard to tune and easy to break.

For anything beyond these options, write a custom recognizer with `defineRecognizer()`
([architecture section 5](architecture.md#5-public-api-target-shape)); `LowHysteresis` and
`classifyPose` are exported for that.
