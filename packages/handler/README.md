# handler-gestures

> Working name. Not published yet. The final package name is an open question (see the repo README).

Framework-agnostic hand-gesture recognition for the browser. Start it on a webcam
`<video>`, then subscribe to typed gesture events.

```ts
// Target API (not implemented yet, see docs/plan-library.md)
import { createHandler } from 'handler-gestures';
import { createMediaPipeTracker } from 'handler-gestures/mediapipe';

const handler = createHandler({ tracker: createMediaPipeTracker() });

handler.on('pinchstart', (e) => console.log('pinch at', e.position, e.hand.handedness));
handler.on('pinchmove', (e) => draw(e.position));
handler.on('zoom', (e) => setScale(e.scale));

await handler.start(); // asks for camera permission, loads the model
// ...
handler.stop();
```

## Install (once published)

```sh
npm install handler-gestures @mediapipe/tasks-vision
```

`@mediapipe/tasks-vision` is a peer dependency so your app controls its version and
how its WASM and model files are served.
