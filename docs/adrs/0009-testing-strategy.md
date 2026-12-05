# ADR-0009: Vitest with recorded landmark fixtures

- Status: Accepted
- Assumes: [ADR-0004](./0004-tracker-adapter.md), [ADR-0005](./0005-gesture-recognition-approach.md)
- Supersedes: none
- Date: 2026-12-05

## Context

Gesture logic must be tested without a webcam. Real landmark data is needed for
realistic tests.

## Decision

- **Vitest** for unit tests (`node` environment by default, `jsdom` per file where DOM is
  touched).
- **Fixtures**: JSON landmark sequences recorded from the demo playground (`D1`), stored in
  `packages/hand-gestures/test/fixtures`, replayed through `ReplayTracker`. Synthetic generators
  for edge cases (threshold jitter, hand loss).
- Manual testing of the live camera path in the demo; optional Playwright smoke test of the
  demo with a fake camera stream (`--use-fake-device-for-media-stream`) later.

## Alternatives considered

- Jest: works, but slower ESM/TypeScript setup; Vitest matches the Vite toolchain.
- Browser-mode tests for everything: slower, not needed for pure logic.

## Consequences

- Coverage focus is the pure pipeline and recognizers, which is where the bugs will be.
