# ADR-0006: Instance-based API with explicit lifecycle and a typed event emitter

- Status: Accepted
- Assumes: [ADR-0004](./0004-tracker-adapter.md)
- Supersedes: none
- Date: 2026-12-05

## Context

The library must be explicitly activated by the host app and then report gestures as
events. It must be safe to import anywhere (including SSR builds and tests), work with any UI
framework, allow more than one instance on a page, and release the camera and model cleanly.
Common shortcuts in hand-tracking examples, such as a global pub/sub singleton or starting the
camera at import time, break these requirements.

## Decision

- `createHandler(options)` returns an instance; no globals, multiple instances allowed.
- Nothing runs on import or construction. `start()` opens the camera and loads the model,
  `stop()` releases both, `pause()/resume()` keep resources but skip inference,
  `dispose()` is final.
- A zero-dependency **typed emitter**: `on(type, listener)` returns an unsubscribe function;
  `off`, `once`. The event map is a TypeScript interface, so payloads are fully typed and
  custom recognizers can extend it.
- Errors: typed `HandlerError` with a `code` (`permission-denied`, `no-camera`,
  `model-load-failed`, `unsupported`), emitted as `error` and rejected from `start()`.

## Alternatives considered

- Extend DOM `EventTarget`: native, but awkward typing and `CustomEvent.detail` wrapping.
- Callback options object (`onPinch`, ...): does not scale with custom gestures.
- RxJS observables: powerful but a heavy dependency for consumers.

## Consequences

- Small API surface that works in any framework; thin React/Vue wrappers are easy later.
- An async-iterator view (`for await (const e of handler.events('pinchmove'))`) can be
  added without breaking changes.
