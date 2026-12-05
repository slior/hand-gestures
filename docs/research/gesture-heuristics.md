# Background: deriving gestures from hand landmarks

Working notes that inform [ADR-0005](../adrs/0005-gesture-recognition-approach.md) and the recognizer designs in `docs/plan-library.md`.

## Input

Per frame and per hand the tracker returns 21 landmarks (wrist, then 4 points per finger:
CMC/MCP, PIP/IP, DIP, TIP), normalized image coordinates plus relative depth, 3D "world"
coordinates in meters, a handedness label and a confidence score.

## Geometric building blocks

- **Distance** between two landmarks, in 3D, divided by a hand-size measure (for example
  wrist to middle-finger MCP) so it does not depend on camera distance or resolution.
- **Finger straightness**: the angles of the finger's three segments (MCP→PIP, PIP→DIP,
  DIP→TIP) are nearly equal when the finger is straight; a large spread means curled.
- **Finger direction**: the angle of the base segment, for example "pointing up" when it is
  close to vertical in image space.
- **Thumb-to-fingertip distance**: the basis of pinch (thumb + index) and snap-like gestures
  (thumb + middle).
- **Palm center and velocity**: average of wrist and MCP points; frame-to-frame deltas over
  real timestamps give speed and direction for swipes and flicks.

## Patterns for robust gestures

- **Arm, then fire.** Many gestures are two-phase: a condition arms a candidate (fingers
  touching, finger straight and vertical), a second condition fires the event (fingers apart,
  finger tilted). This is a small state machine per hand.
- **Two thresholds (hysteresis).** Enter below one value, exit above a clearly larger one,
  so values hovering at the boundary do not flicker.
- **Relative deltas for continuous gestures.** Emit movement since the last event for drag-
  or orbit-style control, and one-shot events for discrete gestures.
- **Smoothing before features.** Raw landmarks jitter a few pixels per frame; a One Euro
  filter removes jitter with little lag.

## Pitfalls

- Thresholds in pixels, tied to one resolution or one distance from the camera.
- Global state shared between hands or between instances.
- Identifying hands only by handedness; labels can flip and two hands can get the same label.
- Processing each hand in isolation, which rules out two-hand gestures such as zoom.
- Flipping coordinates for mirroring in several places instead of once.
- Dropping the z component (or getting operator precedence wrong) in 3D distance math.
