# handler-demo

Private demo app for `hand-gestures`. Never published.

```sh
nvm use            # Node 24
npm install        # from the repo root
npm run dev        # from the repo root, opens http://localhost:5173
```

Press **Start camera** and allow camera access. The page shows the mirrored camera preview
with live hand landmarks (blue: right hand, orange: left hand; white dots are extended
fingertips), per-hand features, FPS, the MediaPipe delegate in use, and an event log.

Camera access requires a secure context: `localhost` works; anything else needs HTTPS. The
MediaPipe model (about 8 MB) and WASM files are downloaded from Google and jsDelivr on first
start; video never leaves the device.

See `docs/plan-demo.md` for what is planned here (gesture playground, then a drawing app).
