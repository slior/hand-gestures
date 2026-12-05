# ADR-0014: Pin the default MediaPipe WASM URL to a known version

- Status: Accepted
- Assumes: [ADR-0003](./0003-hand-tracking-runtime.md), [ADR-0004](./0004-tracker-adapter.md)
- Supersedes: [ADR-0011](./0011-model-asset-loading.md) (only the default `wasmBaseUrl`)
- Date: 2026-12-05

## Context

[ADR-0011](./0011-model-asset-loading.md) says the default `wasmBaseUrl` points to jsDelivr
"for the installed `@mediapipe/tasks-vision` version". While implementing the MediaPipe
tracker adapter we found that `@mediapipe/tasks-vision` does not expose its version at
runtime, and the library cannot read the app's `node_modules` from the browser. The WASM
files and the JavaScript API must come from the same release, or loading can fail in hard to
diagnose ways.

Options:

- **Pin a version in the library** (`MEDIAPIPE_WASM_VERSION`) and build the default URL from
  it; apps on another version pass `wasmBaseUrl`.
- **Require `wasmBaseUrl`** with no default: always correct, but every app must configure it
  before the first run works.
- **Detect the version at build time** in the app (bundler plugin or a generated constant):
  accurate, but ties the library to specific bundlers.
- **Load the JavaScript API from the same CDN URL** instead of the npm peer dependency:
  versions always match, but bypasses the app's bundler, lockfile and CSP rules.

## Decision

- The default `wasmBaseUrl` is
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@<MEDIAPIPE_WASM_VERSION>/wasm`, with
  `MEDIAPIPE_WASM_VERSION` a constant exported from `hand-gestures/mediapipe` (currently
  `1.3.0`, the version the library is built and tested against).
- The peer dependency range stays `^1.3.0`. Apps that install a different version, or that
  self-host, pass `wasmBaseUrl` explicitly (for example, files copied from
  `node_modules/@mediapipe/tasks-vision/wasm`).
- Bumping the tested MediaPipe version means updating the constant and the peer range in the
  same release, with a changeset.
- Everything else in [ADR-0011](./0011-model-asset-loading.md) still applies (default model
  URL, self-hosting, loading only on `start()`).

## Alternatives considered

- Required `wasmBaseUrl`: worse first-run experience.
- Build-time detection: bundler-specific; may be offered later as an optional helper.
- CDN-loaded JavaScript API: loses bundling, lockfile pinning and CSP control.

## Consequences

- Works out of the box when the app's MediaPipe version matches the pinned one.
- An app with a newer MediaPipe minor version may load mismatched WASM unless it sets
  `wasmBaseUrl`; the docs and the `model-load-failed` error message should point to it.
