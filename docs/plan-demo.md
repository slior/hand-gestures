# Implementation plan: demo app (`apps/demo`)

Status: D0, D1 and D2 implemented (see [apps/demo/README.md](../apps/demo/README.md)); D3 not started. A third page, Shaper, has its own plan: [plan-shaper.md](plan-shaper.md).

The demo is a private Vite app that imports the library **by package name only**, exactly
like an external consumer ([ADR-0002](adrs/0002-monorepo-npm-workspaces.md)). It lives in `apps/demo`; later demo apps can be
siblings (`apps/paint`, ...), or pages inside this app, whichever we prefer when we get there.

## D0. Shell (needs library M0)

- Vite + TypeScript, no UI framework ([ADR-0012](adrs/0012-demo-app-stack.md)).
- Layout: mirrored video preview, a canvas layer for overlays, a side panel.
- "Start camera" button (camera permission must come from a user action), status line,
  error display for denied permission / no camera / unsupported browser.
- In dev, Vite aliases the package to its TypeScript source for instant reloads; a
  `build:dist` check builds the app against the built `dist` to validate packaging.

## D1. Gesture playground (needs library M3, grows with M4)

The main tool for building and tuning the library.

- Debug overlay (landmarks, hand ids, handedness, current pose).
- Live event log with filters per event type.
- Tuning panel: smoothing and recognizer thresholds bound to `createHandler` options.
- **Record and export** landmark sequences as JSON fixtures for library tests
  (`packages/hand-gestures/test/fixtures`). This closes the loop between demo and tests.

## D2. Drawing app (needs library M4)

A simple air-drawing program, the first real app on top of the library.

| Gesture                | Action                                                                |
| ---------------------- | --------------------------------------------------------------------- |
| Point (one finger)     | Move a cursor, no ink                                                 |
| Pinch and move         | Draw a stroke (smoothed, with pressure from pinch strength, optional) |
| Two-finger             | Erase under the fingers                                               |
| Two-hand zoom          | Zoom, rotate and pan the canvas                                       |
| Open palm held for 1 s | Clear canvas (with on-screen confirmation)                            |
| Pose `thumbs-up`       | Save as PNG                                                           |

Plus a color palette selectable by hovering the cursor, and undo.

## D3. Deploy (optional)

Static build deployable to GitHub Pages or similar over HTTPS (camera requires it), with
self-hosted model and WASM files under `public/mediapipe/` (ignored by git and fetched by a
script, or served from the CDN).

## Out of scope for the demo

3D scenes (for example Three.js) are out of scope for the first demos.
