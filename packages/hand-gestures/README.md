# hand-gestures

> Not published to npm yet.

Framework-agnostic hand-gesture recognition for the browser. Start it on a webcam
`<video>`, then subscribe to typed gesture events.

```ts
// Target API (not implemented yet, see docs/plan-library.md)
import { createHandler } from 'hand-gestures';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';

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
npm install hand-gestures @mediapipe/tasks-vision
```

`@mediapipe/tasks-vision` is a peer dependency so your app controls its version and
how its WASM and model files are served.
