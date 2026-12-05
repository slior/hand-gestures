# ADR-0004: Tracker adapter interface; MediaPipe as an optional-peer subpath

- Status: Accepted
- Assumes: [ADR-0003](./0003-hand-tracking-runtime.md)
- Supersedes: none
- Date: 2026-12-05

## Context

We want gesture logic to be testable without a camera or a model, the model to be
replaceable, and the core package to have no heavy runtime dependency.

## Decision

Define a small `HandTracker` interface in the core:
`init(): Promise<void>`, `detect(frame, timestampMs): RawHand[]` (sync or async),
`dispose(): void`. The default implementation `createMediaPipeTracker()` lives in the
`hand-gestures/mediapipe` subpath and lazily `import()`s `@mediapipe/tasks-vision`, which is
an **optional peer dependency**. A `ReplayTracker` feeds recorded fixtures in tests and demos.

## Alternatives considered

- Hard-wire MediaPipe in the core: simpler first import, but untestable without the model,
  and every consumer bundles it even if they bring their own tracker.
- Regular (non-peer) dependency on MediaPipe: duplicate copies and version conflicts in apps
  that also use MediaPipe directly.

## Consequences

- Typical usage is two imports (core + adapter). We can add a convenience
  `createHandler({ tracker: 'mediapipe' })` later if it proves annoying.
- The same boundary allows moving inference into a Web Worker later without API changes.
