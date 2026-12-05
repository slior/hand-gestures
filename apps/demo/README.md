# handler-demo

Private demo app for `hand-gestures`. Never published.

```sh
nvm use            # Node 24
npm install        # from the repo root
npm run dev        # from the repo root, opens http://localhost:5173
```

Press **Start camera** and allow camera access. The page shows the mirrored camera preview
with live hand landmarks (blue: right hand, orange: left hand; white dots are extended
fingertips), per-hand pose, active gestures and features, FPS, the MediaPipe delegate in use,
and an event log of gesture starts, ends and taps.

The drawing comes from the library's debug overlay (`createDebugOverlay` from
`hand-gestures/debug`). Gesture overlay: a green ring follows a pointing index finger, a pink dot marks a pinch (more
opaque when tighter), a purple line joins the fingertips of a two-finger pose, a white ring
flashes on a pinch tap, and a dashed yellow line with scale and rotation shows a two-hand zoom
(pinch with both hands, then move them apart, together or around).

The **Tuning** sliders change gesture options live through `handler.setGestureOptions()`:
pinch thresholds, how long a pose must hold, when fingers and the thumb count as extended,
and the zoom dead zone. See `docs/configuration.md` for what each one does.

`src/swipe.ts` is an example custom recognizer built with `defineRecognizer`: move an open
hand quickly left, right, up or down and the log shows a `swipe` event.

Camera access requires a secure context: `localhost` works; anything else needs HTTPS. The
MediaPipe model (about 8 MB) and WASM files are downloaded from Google and jsDelivr on first
start; video never leaves the device.

See `docs/plan-demo.md` for what is planned here (gesture playground, then a drawing app).
