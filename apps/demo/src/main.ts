import './style.css';
import { FINGERS, createHandler, isHandlerError } from 'hand-gestures';
import type { GestureOptions, Hand, HandlerStatus, Pose } from 'hand-gestures';
import { createDebugOverlay } from 'hand-gestures/debug';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
import { swipe } from './swipe';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('overlay');
const toggle = $<HTMLButtonElement>('toggle');
const statusEl = $('status');
const placeholder = $('placeholder');
const statsEl = $('stats');
const handsEl = $('hands');
const logEl = $('log');

const tracker = createMediaPipeTracker();
// Passing our own (empty) <video> makes the library attach the camera to it, so we can show it.
// `use()` adds the example custom recognizer and types its `swipe` event.
const handler = createHandler({ tracker, video }).use(swipe());
// Landmarks, labels and active gestures, drawn by the library's debug overlay.
createDebugOverlay(handler, canvas);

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

// --- gestures ------------------------------------------------------------------------------

const poses = new Map<string, Pose>();
/** Active continuous gestures per hand id, for the side panel. */
const active = new Map<string, Set<string>>();
const ms = (duration: number) => `${Math.round(duration)}ms`;
const ended = (cancelled: boolean) => (cancelled ? ' (cancelled)' : '');

function setActive(hand: Hand, gesture: string, on: boolean): void {
  const set = active.get(hand.id) ?? new Set();
  if (on) set.add(gesture);
  else set.delete(gesture);
  active.set(hand.id, set);
}

handler.on('posechange', ({ hand, pose }) => {
  poses.set(hand.id, pose);
  log(`posechange ${hand.id} ${pose}`);
});
handler.on('handleave', ({ hand }) => {
  poses.delete(hand.id);
  active.delete(hand.id);
});

handler.on('pinchstart', (e) => {
  setActive(e.hand, 'pinch', true);
  log(`pinchstart ${e.hand.id}`);
});
handler.on('pinchend', (e) => {
  setActive(e.hand, 'pinch', false);
  log(`pinchend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
});
handler.on('pinchtap', (e) => log(`pinchtap ${e.hand.id}`));

handler.on('pointerstart', (e) => {
  setActive(e.hand, 'pointer', true);
  log(`pointerstart ${e.hand.id}`);
});
handler.on('pointerend', (e) => {
  setActive(e.hand, 'pointer', false);
  log(`pointerend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
});

handler.on('twofingerstart', (e) => {
  setActive(e.hand, 'two-finger', true);
  log(`twofingerstart ${e.hand.id}`);
});
handler.on('twofingerend', (e) => {
  setActive(e.hand, 'two-finger', false);
  log(`twofingerend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
});

handler.on('zoomstart', (e) => {
  for (const hand of e.hands) setActive(hand, 'zoom', true);
  log(`zoomstart ${e.hands[0].id} + ${e.hands[1].id}`);
});
handler.on('zoomend', (e) => {
  for (const hand of e.hands) setActive(hand, 'zoom', false);
  log(`zoomend ×${e.scale.toFixed(2)} ${deg(e.rotation)}${ended(e.cancelled)}`);
});

handler.on('swipe', (e) => log(`swipe ${e.hand.id} ${e.direction} (${e.speed.toFixed(1)}/s)`));

let frames = 0;
handler.on('frame', ({ frame }) => {
  frames++;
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
      const gestures = [...(active.get(hand.id) ?? [])];
      const lines = [
        `${hand.id} ${hand.handedness}`,
        `pose: ${poses.get(hand.id) ?? '-'}`,
        `gestures: ${gestures.join(', ') || 'none'}`,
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

// --- tuning -------------------------------------------------------------------------------

/** One slider per gesture option; changes apply live through setGestureOptions(). */
const sliders: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  apply: (v: number) => GestureOptions;
}[] = [
  {
    label: 'pinch enter',
    min: 0.1,
    max: 0.5,
    step: 0.01,
    value: 0.25,
    format: (v) => v.toFixed(2),
    apply: (v) => ({ pinch: { enter: v } }),
  },
  {
    label: 'pinch exit',
    min: 0.1,
    max: 0.8,
    step: 0.01,
    value: 0.4,
    format: (v) => v.toFixed(2),
    apply: (v) => ({ pinch: { exit: v } }),
  },
  {
    label: 'pose hold',
    min: 0,
    max: 400,
    step: 10,
    value: 80,
    format: (v) => `${v}ms`,
    apply: (v) => ({ pose: { stableMs: v } }),
  },
  {
    label: 'finger curl',
    min: 0.1,
    max: 0.8,
    step: 0.01,
    value: 0.4,
    format: (v) => v.toFixed(2),
    apply: (v) => ({ fingers: { extendedCurl: v } }),
  },
  {
    label: 'thumb bend',
    min: 20,
    max: 100,
    step: 1,
    value: 57,
    format: (v) => `${v}°`,
    apply: (v) => ({ fingers: { thumbMaxBend: (v * Math.PI) / 180 } }),
  },
  {
    label: 'zoom dead zone',
    min: 0,
    max: 0.1,
    step: 0.005,
    value: 0.02,
    format: (v) => v.toFixed(3),
    apply: (v) => ({ zoom: { deadzone: v } }),
  },
];

$('tuning').replaceChildren(
  ...sliders.flatMap((s) => {
    const label = document.createElement('label');
    label.textContent = s.label;
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step, value: s.value });
    input.setAttribute('aria-label', s.label);
    const output = document.createElement('output');
    output.textContent = s.format(s.value);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      try {
        handler.setGestureOptions(s.apply(v));
        output.textContent = s.format(v);
      } catch (error) {
        // e.g. pinch enter above exit: put the slider back.
        log(isHandlerError(error) ? error.message : String(error));
        input.value = String(s.value);
        return;
      }
      s.value = v;
    });
    return [label, input, output];
  }),
);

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
    active.clear();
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
