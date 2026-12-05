# Notes on the reference repo: liady/solar-hands

Source: https://github.com/liady/solar-hands (accompanying code for a Reversim 2022 talk).
Explored on 2026-12-05. We keep the gesture-recognition ideas only; nothing from the
solar-system scene, Three.js, GSAP or textures carries over.

## How it tracks hands

- `@tensorflow-models/hand-pose-detection` with `SupportedModels.MediaPipeHands`,
  `runtime: "mediapipe"`, `modelType: "full"`, `maxHands: 2`. The model and WASM are loaded
  from jsDelivr (`@mediapipe/hands`). The TF.js WASM backend is also set up but is unused with
  the mediapipe runtime.
- A `requestAnimationFrame` loop awaits `detector.estimateHands(video)` each frame.
- Each result has `handedness` ("Left"/"Right") and 21 named `keypoints` in **pixel**
  coordinates of a 1920x1080 video (`wrist`, `thumb_cmc` ... `pinky_finger_tip`).
- Every hand is published on a global pub/sub bus as `"hand"` with keypoints keyed by name.

## How gestures are derived

All detectors are per-hand, stateless functions plus a module-level "candidate" object per
hand (a tiny two-state machine: armed, then fire on a release condition).

| Gesture                   | Arm condition                                                                                             | Fire condition                                           | Notes                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **snap** (left hand only) | thumb tip to middle tip < 25px and middle finger straight (angle > 150 degrees)                           | distance > 60px while thumb stays above and unbent       | Emits position of thumb tip.                                                    |
| **flick**                 | thumb to index tip < 25px (a pinch) near a scene object                                                   | distance > 80px                                          | Direction = unit vector from finger to object. A "pinch then release".          |
| **rotate**                | index finger straight (3 segment angles within 15 degrees) and vertical (about 90 degrees) over an object | finger tilts to an end angle (115 or 50 degrees by hand) | "Finger wave" that spins an object.                                             |
| **orbit**                 | index, middle and ring fingers straight and vertical                                                      | each frame the index tip moves > 2px in both x and y     | Emits deltaX/deltaY, used for camera rotate (right hand) and dolly (left hand). |

Useful building blocks worth keeping (re-implemented, not copied):

- Landmark geometry: distances, segment angles, "finger straight" = low variance of segment
  angles along a finger, "finger vertical" = base segment angle near 90 degrees.
- Arm/fire state machines with **two thresholds** (enter < 25, exit > 60/80): this is
  hysteresis, and it is what makes the gestures feel stable.
- Emitting relative deltas for continuous gestures (orbit) and one-shot events for discrete
  ones (snap, flick).

## Problems we should not inherit

- **Deprecated stack.** `@mediapipe/hands` (legacy Solutions) and
  `@tensorflow-models/hand-pose-detection` are no longer developed; Google's supported web API
  is `@mediapipe/tasks-vision` (`HandLandmarker`, `GestureRecognizer`).
- **Pixel thresholds tied to 1920x1080.** Thresholds must be relative to hand size (for
  example, palm width) so gestures work at any distance from the camera and any resolution.
- **Global singletons and DOM ids** (`events`, `context`, `#video`, `#output2`), plus
  Three.js unprojection inside detectors. The library must be instance-based and must not
  know about any scene.
- **No smoothing.** Raw landmarks jitter; a filter (One Euro) is needed for drawing.
- **No hand identity.** Hands are keyed by handedness only, so two hands with the same
  label, or a label flip, break state. Need stable per-hand ids.
- **No two-hand gestures.** Each hand is processed independently, so zoom/rotate with two
  hands is not possible.
- **Mirroring confusion.** The video is flipped in several places by hand
  (`1920 - x`, canvas `scale(-1, 1)`), and handedness semantics are implicit.
- **Bugs to avoid:** `distance()` computes z as `p1.z || 0 - p2.z || 0`, which ignores
  `p2.z` because of operator precedence; `drawPoint` swaps x/y; `console.log` per keypoint per
  frame; `alert()` on detector error; `snap` only works for the left hand.
