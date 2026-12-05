# ADR-0005: Gesture recognition by hand-relative features and hysteresis state machines

- Status: Accepted
- Assumes: [ADR-0003](./0003-hand-tracking-runtime.md)
- Supersedes: none
- Date: 2026-12-05

## Context

The tracker ([ADR-0003](./0003-hand-tracking-runtime.md)) gives us, per frame and per hand, 21 landmarks plus handedness. Turning
that into gestures involves two separate questions.

**1. How to track: what signal do recognizers look at?**

- _Raw landmark coordinates._ Simple, but distances depend on camera resolution and on how far
  the hand is from the camera: a pinch at 40 cm and at 1.5 m differ by a factor of 3 or more
  in image space. Fixed pixel thresholds only work at one distance and one resolution.
- _Hand-relative features._ Normalize distances by a hand-size measure (for example, wrist to
  middle-finger knuckle, or palm width), and describe fingers by angles between segments
  (straight vs. curled). Thresholds then work across distances and cameras.
- _Smoothing._ Landmarks jitter by a few pixels per frame even when the hand is still.
  Options: none (jittery cursors and strokes), a fixed exponential moving average (smooth but
  laggy on fast moves), a Kalman filter (good but needs a motion model and tuning), or the
  **One Euro filter**, which adapts its cutoff to speed: strong smoothing when slow, low lag
  when fast. It is the standard choice for pointer-like input.

**2. How to define gestures: what turns features into events?**

- _Stateless per-frame rules_ (`pinch = thumbIndexDistance < t`). Easy to write, but values
  near the threshold flicker on and off, producing bursts of start/end events.
- _State machines with hysteresis._ Separate enter and exit thresholds (for example, enter a
  pinch below 0.25 hand units, leave it above 0.40), plus a minimum duration before a gesture
  counts. Stable, explainable and tunable. Also the natural way to express dynamic gestures
  (arm on one condition, fire on another) and start/move/end lifecycles.
- _ML pose classifier_ (MediaPipe `GestureRecognizer` or a custom model). Good at static
  hand shapes, but only covers a fixed set (or needs training data), is opaque to tune, and
  does not handle motion, two-hand gestures or continuous tracking.
- _Template matching over time_ (for example, dynamic time warping on recorded trajectories).
  Suited to complex movement gestures such as drawn shapes; overkill for pinch, point or zoom.

We also need to handle conflicts: the same hand can satisfy "pointing" and "pinching" at
once, and a two-hand zoom is built from two single-hand pinches.

## Decision

- Compute per-frame **features** in hand-scale units: finger extended/curled from segment
  angles, thumb-to-fingertip distances divided by hand size, palm center, velocities, and for
  two hands their distance, angle and midpoint.
- Smooth landmarks with a **One Euro filter** before feature extraction; keep raw values
  available.
- Each gesture is a **recognizer**: a small deterministic state machine
  (`idle → candidate → active → idle`) with separate enter/exit thresholds (hysteresis) and a
  minimum duration (debounce). Continuous gestures emit `start/move/end`; discrete ones emit a
  single event. Losing a hand always ends its active gestures.
- An **arbitration** step resolves conflicts (pinch over pointer on the same hand, two-hand
  zoom over single-hand pinch).
- Recognizers are pluggable via `defineRecognizer()`, so apps can add their own gestures on
  the same features.

## Alternatives considered

- Raw pixel coordinates with fixed thresholds: breaks with distance and resolution.
- Stateless threshold checks: flicker at the boundary.
- ML pose classifier as the main mechanism: static poses only, fixed vocabulary, hard to tune.
  May be added later as an extra input to the `pose` recognizer.
- Template matching: reserved for future complex motion gestures if needed.

## Consequences

- All thresholds are documented options with sensible defaults; the demo gets a tuning panel.
- Recognizers are pure functions of frames and timestamps, so they are fully unit-testable
  with recorded fixtures ([ADR-0009](./0009-testing-strategy.md)).
- Static poses are defined by hand-written rules, which need tuning across people and
  cameras.
