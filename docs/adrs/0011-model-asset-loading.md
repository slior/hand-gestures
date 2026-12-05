# ADR-0011: Model and WASM asset loading: CDN by default, self-hostable

- Status: Accepted; default `wasmBaseUrl` superseded by [ADR-0014](./0014-pinned-mediapipe-wasm-version.md)
- Assumes: [ADR-0003](./0003-hand-tracking-runtime.md), [ADR-0004](./0004-tracker-adapter.md)
- Supersedes: none
- Date: 2026-12-05

## Context

MediaPipe needs a WASM fileset and a `.task` model file at runtime. Bundling them into the
npm package would make it ~10 MB and duplicate what the peer dependency already ships.

## Decision

- Default `wasmBaseUrl` to jsDelivr for the installed `@mediapipe/tasks-vision` version and
  `modelAssetPath` to Google's hosted `hand_landmarker.task` (float16).
- Both are options. Docs show how to self-host (copy `node_modules/@mediapipe/tasks-vision/wasm`
  and the model into the app's static folder) for offline use, strict CSP, or privacy.
- Loading happens in `start()`, never at import.

## Alternatives considered

- Ship the model inside the package: large, slow installs, licensing of redistribution.
- Require apps to always provide URLs: worse first-run experience.

## Consequences

- Default setup depends on two third-party CDNs; documented clearly.
