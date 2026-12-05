# handler-demo

Private demo app for `hand-gestures`, never published. Two pages:

- **Playground** (`/`): tune and inspect gestures, record test fixtures.
- **Drawing** (`/draw.html`): an air-drawing app built only on the library's public API.

```sh
nvm use            # Node 24
npm install        # from the repo root
npm run dev        # from the repo root, opens http://localhost:5173
```

Camera access needs a secure context: `localhost` works; anything else needs HTTPS. The
MediaPipe model (about 8 MB) and WASM files are downloaded from Google and jsDelivr on first
start; video never leaves the device.

## Playground

Press **Start camera** and allow camera access.

- **Stage:** the mirrored camera with the library's debug overlay (`createDebugOverlay`):
  landmarks (blue right hand, orange left; white dots are extended fingertips), ids, pose,
  and active gestures (green ring: pointer, pink dot: pinch, purple line: two fingers, white
  flash: pinch tap, dashed yellow line: two-hand zoom with scale and rotation).
- **Hands:** per hand, its pose, active gestures, extended fingers, pinch distance, index
  curl and thumb bend/reach. Use these numbers to tune.
- **Gesture tuning:** sliders bound to `handler.setGestureOptions()`, applied live.
- **Smoothing:** One Euro `minCutoff` and `beta`. Smoothing is fixed per handler, so a change
  rebuilds the handler and restarts tracking (a recording keeps going).
- **Record fixture:** records the tracker's raw output and downloads it as a JSON fixture in
  the library's test format. Move the file to `packages/hand-gestures/test/fixtures/` to use
  it in tests.
- **Events:** the event log, filterable by group; per-frame move events are off by default.

`src/swipe.ts` is an example custom recognizer built with `defineRecognizer`: move an open
hand quickly left, right, up or down and the log shows a `swipe` event.

## Drawing

| Gesture                             | Action                                                      |
| ----------------------------------- | ----------------------------------------------------------- |
| Point (index finger)                | Move the cursor. Hover a button for 0.7 s to press it.      |
| Pinch and move                      | Draw. Pinch tightness sets the width when "pressure" is on. |
| Pinch tap on a button               | Press it.                                                   |
| Index and middle fingers together   | Eraser (spread them apart to stop erasing).                 |
| Pinch with both hands and move      | Zoom, rotate and pan the canvas.                            |
| Pinky up (others curled), 1 s + 1 s | Clear (asks first; lower the pinky to cancel; undoable).    |

The toolbar has the color palette, Undo, Save PNG (what is on screen) and Clear; they also work with the mouse.
Keyboard: Ctrl/⌘+Z undo, `0` resets the view, `H` toggles the help panel. The camera frame's
outer 10% maps outside the screen, so the screen edges are reachable without leaving the
camera's view.

## Scripts

```sh
npm run dev -w handler-demo         # dev server (the library is aliased to its source)
npm test -w handler-demo            # unit tests: drawing model, view math, dwell, recorder
npm run build -w handler-demo       # production build of both pages
npm run build:dist -w handler-demo  # build against the library's dist output (packaging check)
npm run preview -w handler-demo     # serve the production build
```

The drawing logic that does not need a camera lives in `src/draw/model.ts` (strokes,
erasing, undo), `src/draw/view.ts` (zoom/rotate/pan math) and `src/draw/dwell.ts`
(hover-to-press and pose hold timers), and is unit tested in `test/`.
