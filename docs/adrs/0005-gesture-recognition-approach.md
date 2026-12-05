# ADR-0005: Gesture recognition by hand-relative features and hysteresis state machines

- Status: Proposed
- Date: 2026-12-05

## Context

solar-hands showed that simple geometric rules on landmarks work well (finger straightness
from segment angles, thumb-to-tip distances, arm-then-fire with two thresholds). Its rules
used pixel thresholds for a 1920x1080 video, had no smoothing and treated hands independently.

## Decision

- Compute per-frame **features** in hand-scale units (distances divided by palm size) so
  thresholds are independent of camera resolution and hand distance.
- Smooth landmarks with a **One Euro filter** before feature extraction.
- Each gesture is a **recognizer**: a small deterministic state machine
  (`idle → candidate → active → idle`) with separate enter/exit thresholds (hysteresis) and a
  minimum duration (debounce). Continuous gestures emit `start/move/end`; discrete ones emit a
  single event. Losing a hand always ends its active gestures.
- An **arbitration** step resolves conflicts (pinch over pointer, zoom over single pinch).
- Recognizers are pluggable via `defineRecognizer()`.

## Alternatives considered

- ML classifier for poses (GestureRecognizer or a custom model): good for static poses only,
  opaque, hard to tune; dynamic gestures still need state machines.
- Pure threshold checks without state: flickers at the boundary.

## Consequences

- All thresholds are documented options with sensible defaults; the demo gets a tuning panel.
- Recognizers are pure functions of frames and timestamps, so they are fully unit-testable.
