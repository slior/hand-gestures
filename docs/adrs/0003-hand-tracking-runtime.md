# ADR-0003: Hand-tracking runtime: MediaPipe Tasks Vision HandLandmarker

- Status: Proposed (needs Lior's confirmation)
- Date: 2026-12-05

## Context

We need 21-point hand landmarks for up to two hands, in real time, in all major browsers,
running on-device. The reference repo (solar-hands) uses
`@tensorflow-models/hand-pose-detection` with the legacy `@mediapipe/hands` runtime. Both are
no longer developed; `@mediapipe/hands` was last meaningfully updated in 2023 and Google's
supported successor is `@mediapipe/tasks-vision` (currently 1.3.0), which provides
`HandLandmarker` and `GestureRecognizer`.

## Decision

Use `HandLandmarker` from `@mediapipe/tasks-vision` in `VIDEO` running mode, `numHands: 2`,
GPU delegate with CPU fallback. Derive all gestures ourselves from landmarks (ADR-0005).
Access it only through the tracker adapter (ADR-0004) so it can be replaced.

## Alternatives considered

- **Legacy stack used by solar-hands** (`hand-pose-detection` + `@mediapipe/hands` or TF.js
  runtime): proven in the talk, but unmaintained, heavier (TF.js), older models.
- **MediaPipe `GestureRecognizer`**: same landmarks plus a built-in classifier for 7 static
  gestures (Open_Palm, Closed_Fist, Pointing_Up, Victory, Thumb_Up, Thumb_Down, ILoveYou).
  Useful but only static poses, larger download, less tunable. Possible later as an
  alternative adapter.
- **TF.js models directly / other vendors**: more code, worse accuracy or licensing unknowns.

## Consequences

- About 8 MB model + WASM download on first start (cacheable, self-hostable, ADR-0011).
- Landmarks are normalized to the input image; handedness is reported for the subject's
  real hand assuming a mirrored camera, which we normalize (ADR-0007).
- Apache-2.0 licensed dependency.
