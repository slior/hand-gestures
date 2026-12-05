---
'hand-gestures': minor
---

Make gesture sensitivity tunable and safe: `gestures.fingers` (`extendedCurl`, `thumbMaxBend`), `gestures.zoom.deadzone`, `handler.setGestureOptions()` and `handler.gestureOptions` for changes while running, and option validation in `createHandler` and `createMediaPipeTracker` (new error code `invalid-options`). Hand-identity and smoothing internals are documented as advanced.
