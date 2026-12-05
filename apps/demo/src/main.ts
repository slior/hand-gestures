import './style.css';
import { FINGERS, createHandler, isHandlerError } from 'hand-gestures';
import type { Hand, HandlerStatus } from 'hand-gestures';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
import { drawHands, fitCanvas } from './draw';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('overlay');
const toggle = $<HTMLButtonElement>('toggle');
const statusEl = $('status');
const placeholder = $('placeholder');
const statsEl = $('stats');
const handsEl = $('hands');
const logEl = $('log');
const ctx = canvas.getContext('2d')!;

const tracker = createMediaPipeTracker();
// Passing our own (empty) <video> makes the library attach the camera to it, so we can show it.
const handler = createHandler({ tracker, video });

// --- events -------------------------------------------------------------------------------

function log(text: string): void {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()} ${text}`;
  logEl.prepend(li);
  while (logEl.children.length > 15) logEl.lastElementChild!.remove();
}

handler.on('statuschange', ({ status }) => {
  statusEl.textContent = status;
  toggle.textContent = status === 'running' || status === 'paused' ? 'Stop' : 'Start camera';
  toggle.disabled = status === 'starting';
  placeholder.hidden = status === 'running' || status === 'paused';
  log(`status ${status}`);
});
handler.on('handenter', ({ hand }) => log(`handenter ${hand.id} ${hand.handedness}`));
handler.on('handleave', ({ hand }) => log(`handleave ${hand.id}`));
handler.on('error', ({ error }) => log(`error ${error.code}: ${error.message}`));

let frames = 0;
handler.on('frame', ({ frame }) => {
  frames++;
  fitCanvas(canvas);
  drawHands(ctx, frame.hands);
  renderHands(frame.hands);
});

// --- UI -----------------------------------------------------------------------------------

const deg = (radians: number) => `${Math.round((radians * 180) / Math.PI)}°`;

function renderHands(hands: readonly Hand[]): void {
  handsEl.replaceChildren(
    ...hands.map((hand) => {
      const li = document.createElement('li');
      const f = hand.features;
      if (!f) {
        li.textContent = `${hand.id} ${hand.handedness}`;
        return li;
      }
      const extended = FINGERS.filter((n) => f.fingers[n].extended).join(', ') || 'none';
      const thumb = f.fingers.thumb;
      // Thumb counts as extended when bend < 57° and reach > 1 (see pipeline/features.ts).
      const lines = [
        `${hand.id} ${hand.handedness}`,
        `extended: ${extended}`,
        `pinch: ${f.pinchDistance.toFixed(2)}`,
        `thumb: bend ${deg(thumb.bend)}, reach ${thumb.reach.toFixed(2)}, ${thumb.extended ? 'extended' : 'not extended'}`,
      ];
      li.style.whiteSpace = 'pre-line';
      li.textContent = lines.join('\n');
      return li;
    }),
  );
}

function renderStats(fps: number, status: HandlerStatus): void {
  const rows: [string, string][] = [
    ['status', status],
    ['fps', fps.toFixed(0)],
    ['delegate', tracker.activeDelegate ?? '-'],
    ['video', video.videoWidth ? `${video.videoWidth}×${video.videoHeight}` : '-'],
  ];
  statsEl.replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      return [dt, dd];
    }),
  );
}

setInterval(() => {
  renderStats(frames, handler.status);
  frames = 0;
}, 1000);
renderStats(0, handler.status);

video.addEventListener('loadedmetadata', () => {
  $('stage').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
});

toggle.addEventListener('click', async () => {
  if (handler.status === 'running' || handler.status === 'paused') {
    handler.stop();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    handsEl.replaceChildren();
    return;
  }
  try {
    await handler.start();
  } catch (error) {
    const message = isHandlerError(error, 'permission-denied')
      ? 'Camera permission was denied. Allow it in the browser and try again.'
      : String(error);
    placeholder.textContent = message;
  }
});
