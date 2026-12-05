import './style.css';
import { FINGERS, createHandler, isHandlerError } from 'hand-gestures';
import type {
  GestureOptions,
  Hand,
  Handler,
  HandlerEventMap,
  HandlerStatus,
  Pose,
  SmoothingOptions,
} from 'hand-gestures';
import { createDebugOverlay } from 'hand-gestures/debug';
import type { DebugOverlay } from 'hand-gestures/debug';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
import { $, download, stamp } from './shared/dom';
import { createRecordingTracker } from './shared/recorder';
import { swipe } from './swipe';
import type { SwipeEvent } from './swipe';

const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('overlay');
const toggle = $<HTMLButtonElement>('toggle');
const statusEl = $('status');
const placeholder = $('placeholder');
const statsEl = $('stats');
const handsEl = $('hands');
const logEl = $('log');
const recToggle = $<HTMLButtonElement>('rec-toggle');
const recStatus = $('rec-status');
const recDescription = $<HTMLInputElement>('rec-description');

const mediapipe = createMediaPipeTracker();
// Records raw tracker output on demand, for library test fixtures.
const tracker = createRecordingTracker(mediapipe);

type Events = HandlerEventMap & { swipe: SwipeEvent };
type PlaygroundHandler = Handler<Events>;

let smoothing: SmoothingOptions = { minCutoff: 1.5, beta: 10 };
let gestureOptions: GestureOptions = {};
let handler: PlaygroundHandler;
let overlay: DebugOverlay | undefined;

const deg = (radians: number) => `${Math.round((radians * 180) / Math.PI)}°`;
const ms = (duration: number) => `${Math.round(duration)}ms`;
const ended = (cancelled: boolean) => (cancelled ? ' (cancelled)' : '');
const xy = (p: { x: number; y: number }) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`;

// --- event log with filters -------------------------------------------------------------

/** Event groups for the log filters; `on` is the default. */
const GROUPS = {
  lifecycle: { label: 'status & errors', on: true, types: ['statuschange', 'error'] },
  hands: { label: 'hands', on: true, types: ['handenter', 'handleave'] },
  pose: { label: 'poses', on: true, types: ['posechange'] },
  pinch: { label: 'pinch', on: true, types: ['pinchstart', 'pinchend', 'pinchtap'] },
  pointer: { label: 'pointer', on: true, types: ['pointerstart', 'pointerend'] },
  twoFinger: { label: 'two-finger', on: true, types: ['twofingerstart', 'twofingerend'] },
  zoom: { label: 'zoom', on: true, types: ['zoomstart', 'zoomend'] },
  swipe: { label: 'swipe (custom)', on: true, types: ['swipe'] },
  moves: {
    label: 'move events',
    on: false,
    types: ['pinchmove', 'pointermove', 'twofingermove', 'zoom'],
  },
} as const;
type Group = keyof typeof GROUPS;

const groupOf = new Map<string, Group>();
for (const [group, def] of Object.entries(GROUPS) as [Group, (typeof GROUPS)[Group]][]) {
  for (const type of def.types) groupOf.set(type, group);
}
const shown = new Set<Group>((Object.keys(GROUPS) as Group[]).filter((g) => GROUPS[g].on));
const MAX_LOG = 200;
const entries: { group: Group; text: string }[] = [];

function renderLog(): void {
  const visible = entries
    .filter((e) => shown.has(e.group))
    .slice(-50)
    .reverse();
  logEl.replaceChildren(
    ...visible.map((e) => {
      const li = document.createElement('li');
      li.textContent = e.text;
      return li;
    }),
  );
}

let logQueued = false;
function log(type: string, text: string): void {
  const group = groupOf.get(type) ?? 'lifecycle';
  entries.push({ group, text: `${new Date().toLocaleTimeString()} ${text}` });
  if (entries.length > MAX_LOG) entries.splice(0, entries.length - MAX_LOG);
  // Move events arrive every frame; render at most once per animation frame.
  if (!logQueued) {
    logQueued = true;
    requestAnimationFrame(() => {
      logQueued = false;
      renderLog();
    });
  }
}

const filtersEl = $('filters');
for (const [group, def] of Object.entries(GROUPS) as [Group, (typeof GROUPS)[Group]][]) {
  const label = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = def.on;
  box.addEventListener('change', () => {
    if (box.checked) shown.add(group);
    else shown.delete(group);
    renderLog();
  });
  label.append(box, ` ${def.label}`);
  filtersEl.append(label);
}

// --- per-hand state for the side panel -----------------------------------------------------

const poses = new Map<string, Pose>();
const active = new Map<string, Set<string>>();

function setActive(hand: Hand, gesture: string, on: boolean): void {
  const set = active.get(hand.id) ?? new Set();
  if (on) set.add(gesture);
  else set.delete(gesture);
  active.set(hand.id, set);
}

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
      const gestures = [...(active.get(hand.id) ?? [])];
      li.style.whiteSpace = 'pre-line';
      li.textContent = [
        `${hand.id} ${hand.handedness}`,
        `pose: ${poses.get(hand.id) ?? '-'}`,
        `gestures: ${gestures.join(', ') || 'none'}`,
        `extended: ${extended}`,
        `pinch: ${f.pinchDistance.toFixed(2)}`,
        `index curl: ${f.fingers.index.curl.toFixed(2)}`,
        `thumb: bend ${deg(thumb.bend)}, reach ${thumb.reach.toFixed(2)}`,
        // Index-middle tip distance: the drawing app's eraser needs the fingers together.
        `index-middle spread: ${(
          Math.hypot(
            f.fingers.index.tip.x - f.fingers.middle.tip.x,
            f.fingers.index.tip.y - f.fingers.middle.tip.y,
            f.fingers.index.tip.z - f.fingers.middle.tip.z,
          ) / f.handScale
        ).toFixed(2)}`,
      ].join('\n');
      return li;
    }),
  );
}

// --- handler --------------------------------------------------------------------------------

let frames = 0;
/** `true` while {@link rebuildHandler} swaps handlers. */
let rebuilding = false;
/** The pending `start()`, so a rebuild never disposes a handler that is still starting. */
let starting: Promise<void> | undefined;
/** Rebuilds run one at a time. */
let rebuildQueue: Promise<void> = Promise.resolve();

function renderStatus(status: HandlerStatus): void {
  statusEl.textContent = status;
  const live = status === 'running' || status === 'paused';
  toggle.textContent = live ? 'Stop' : 'Start camera';
  toggle.disabled = status === 'starting';
  placeholder.hidden = live;
  recToggle.disabled = !live;
  if (!live && tracker.recording) stopRecording();
  if (!live) recStatus.textContent = 'Start the camera first.';
  else if (!tracker.recording) recStatus.textContent = '';
}

/** Creates the handler with the current smoothing, wiring every listener. */
function createPlaygroundHandler(): PlaygroundHandler {
  // Passing our own empty video element makes the library attach the camera to it.
  const h = createHandler({ tracker, video, smoothing, gestures: gestureOptions }).use(swipe());
  overlay = createDebugOverlay(h, canvas);

  h.on('statuschange', ({ status }) => {
    // While the handler is being replaced, the old one's stop/dispose is not a real stop.
    if (rebuilding) return;
    renderStatus(status);
    log('statuschange', `status ${status}`);
  });
  h.on('error', ({ error }) => log('error', `error ${error.code}: ${error.message}`));
  h.on('handenter', ({ hand }) => log('handenter', `handenter ${hand.id} ${hand.handedness}`));
  h.on('handleave', ({ hand }) => {
    poses.delete(hand.id);
    active.delete(hand.id);
    log('handleave', `handleave ${hand.id}`);
  });
  h.on('posechange', ({ hand, pose }) => {
    poses.set(hand.id, pose);
    log('posechange', `posechange ${hand.id} ${pose}`);
  });

  h.on('pinchstart', (e) => {
    setActive(e.hand, 'pinch', true);
    log('pinchstart', `pinchstart ${e.hand.id} ${xy(e.position)}`);
  });
  h.on('pinchmove', (e) =>
    log('pinchmove', `pinchmove ${e.hand.id} ${xy(e.position)} strength ${e.strength.toFixed(2)}`),
  );
  h.on('pinchend', (e) => {
    setActive(e.hand, 'pinch', false);
    log('pinchend', `pinchend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
  });
  h.on('pinchtap', (e) => log('pinchtap', `pinchtap ${e.hand.id} ${xy(e.position)}`));

  h.on('pointerstart', (e) => {
    setActive(e.hand, 'pointer', true);
    log('pointerstart', `pointerstart ${e.hand.id} ${xy(e.position)}`);
  });
  h.on('pointermove', (e) => log('pointermove', `pointermove ${e.hand.id} ${xy(e.position)}`));
  h.on('pointerend', (e) => {
    setActive(e.hand, 'pointer', false);
    log('pointerend', `pointerend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
  });

  h.on('twofingerstart', (e) => {
    setActive(e.hand, 'two-finger', true);
    log('twofingerstart', `twofingerstart ${e.hand.id}`);
  });
  h.on('twofingermove', (e) =>
    log('twofingermove', `twofingermove ${e.hand.id} spread ${e.spread.toFixed(2)}`),
  );
  h.on('twofingerend', (e) => {
    setActive(e.hand, 'two-finger', false);
    log('twofingerend', `twofingerend ${e.hand.id} ${ms(e.duration)}${ended(e.cancelled)}`);
  });

  h.on('zoomstart', (e) => {
    for (const hand of e.hands) setActive(hand, 'zoom', true);
    log('zoomstart', `zoomstart ${e.hands[0].id} + ${e.hands[1].id}`);
  });
  h.on('zoom', (e) => log('zoom', `zoom ×${e.scale.toFixed(2)} ${deg(e.rotation)}`));
  h.on('zoomend', (e) => {
    for (const hand of e.hands) setActive(hand, 'zoom', false);
    log('zoomend', `zoomend ×${e.scale.toFixed(2)} ${deg(e.rotation)}${ended(e.cancelled)}`);
  });

  h.on('swipe', (e) => log('swipe', `swipe ${e.hand.id} ${e.direction} (${e.speed.toFixed(1)}/s)`));

  h.on('frame', ({ frame }) => {
    frames++;
    renderHands(frame.hands);
    if (tracker.recording) recStatus.textContent = `Recording: ${tracker.frameCount} frames`;
  });
  return h;
}

handler = createPlaygroundHandler();

async function start(): Promise<void> {
  try {
    starting = handler.start();
    await starting;
  } catch (error) {
    placeholder.textContent = isHandlerError(error, 'permission-denied')
      ? 'Camera permission was denied. Allow it in the browser and try again.'
      : String(error);
  } finally {
    starting = undefined;
  }
}

function stop(): void {
  handler.stop();
  active.clear();
  poses.clear();
  handsEl.replaceChildren();
}

toggle.addEventListener('click', () => {
  if (handler.status === 'running' || handler.status === 'paused') stop();
  else void start();
});

/**
 * Replaces the handler (smoothing is fixed per handler), restarting tracking if it was on.
 * Rebuilds are queued, and each waits for a pending `start()` to settle first: the handlers
 * share one tracker and one video element, so an old handler finishing its start late would
 * otherwise dispose the tracker or blank the video of the new one. A recording keeps going.
 */
function rebuildHandler(): Promise<void> {
  rebuildQueue = rebuildQueue.then(async () => {
    await starting?.catch(() => {});
    const wasLive = handler.status === 'running' || handler.status === 'paused';
    gestureOptions = handler.gestureOptions;
    rebuilding = true;
    try {
      overlay?.dispose();
      handler.dispose();
    } finally {
      rebuilding = false;
    }
    active.clear();
    poses.clear();
    handler = createPlaygroundHandler();
    if (wasLive) await start();
    else renderStatus(handler.status);
  });
  return rebuildQueue;
}

// --- tuning panels ----------------------------------------------------------------------------

interface Slider {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  /** Applies the value; throw to reject it. */
  apply: (v: number) => void;
}

function renderSliders(form: HTMLElement, sliders: Slider[], on: 'input' | 'change'): void {
  form.replaceChildren(
    ...sliders.flatMap((s) => {
      const label = document.createElement('label');
      label.textContent = s.label;
      const input = document.createElement('input');
      Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step, value: s.value });
      input.setAttribute('aria-label', s.label);
      const output = document.createElement('output');
      output.textContent = s.format(s.value);
      input.addEventListener('input', () => (output.textContent = s.format(Number(input.value))));
      input.addEventListener(on, () => {
        const v = Number(input.value);
        try {
          s.apply(v);
          s.value = v;
        } catch (error) {
          // e.g. pinch enter above exit: put the slider back.
          log('error', isHandlerError(error) ? error.message : String(error));
          input.value = String(s.value);
          output.textContent = s.format(s.value);
        }
      });
      return [label, input, output];
    }),
  );
}

const setGesture = (options: GestureOptions) => handler.setGestureOptions(options);
const fixed2 = (v: number) => v.toFixed(2);

renderSliders(
  $('tuning'),
  [
    {
      label: 'pinch enter',
      min: 0.1,
      max: 0.5,
      step: 0.01,
      value: 0.25,
      format: fixed2,
      apply: (v) => setGesture({ pinch: { enter: v } }),
    },
    {
      label: 'pinch exit',
      min: 0.1,
      max: 0.8,
      step: 0.01,
      value: 0.4,
      format: fixed2,
      apply: (v) => setGesture({ pinch: { exit: v } }),
    },
    {
      label: 'tap max',
      min: 100,
      max: 800,
      step: 10,
      value: 300,
      format: (v) => `${v}ms`,
      apply: (v) => setGesture({ pinch: { tapMaxMs: v } }),
    },
    {
      label: 'pose hold',
      min: 0,
      max: 400,
      step: 10,
      value: 80,
      format: (v) => `${v}ms`,
      apply: (v) => setGesture({ pose: { stableMs: v } }),
    },
    {
      label: 'finger curl',
      min: 0.1,
      max: 0.8,
      step: 0.01,
      value: 0.4,
      format: fixed2,
      apply: (v) => setGesture({ fingers: { extendedCurl: v } }),
    },
    {
      label: 'thumb bend',
      min: 20,
      max: 100,
      step: 1,
      value: 57,
      format: (v) => `${v}°`,
      apply: (v) => setGesture({ fingers: { thumbMaxBend: (v * Math.PI) / 180 } }),
    },
    {
      label: 'zoom dead zone',
      min: 0,
      max: 0.1,
      step: 0.005,
      value: 0.02,
      format: (v) => v.toFixed(3),
      apply: (v) => setGesture({ zoom: { deadzone: v } }),
    },
  ],
  'input',
);

renderSliders(
  $('smoothing'),
  [
    {
      label: 'min cutoff',
      min: 0.1,
      max: 5,
      step: 0.1,
      value: 1.5,
      format: (v) => `${v.toFixed(1)}Hz`,
      apply: (v) => {
        smoothing = { ...smoothing, minCutoff: v };
        void rebuildHandler();
      },
    },
    {
      label: 'beta',
      min: 0,
      max: 40,
      step: 1,
      value: 10,
      format: (v) => String(v),
      apply: (v) => {
        smoothing = { ...smoothing, beta: v };
        void rebuildHandler();
      },
    },
  ],
  'change',
);

// --- fixture recording ------------------------------------------------------------------------

function stopRecording(): void {
  const fixture = tracker.stop(recDescription.value.trim() || undefined);
  recToggle.textContent = 'Record';
  if (fixture.frames.length === 0) {
    recStatus.textContent = 'Nothing recorded.';
    return;
  }
  const json = JSON.stringify(fixture, null, 2);
  download(new Blob([json], { type: 'application/json' }), `fixture-${stamp()}.json`);
  recStatus.textContent = `Saved ${fixture.frames.length} frames. Move it to packages/hand-gestures/test/fixtures.`;
}

recToggle.addEventListener('click', () => {
  if (tracker.recording) {
    stopRecording();
  } else {
    tracker.start();
    recToggle.textContent = 'Stop and download';
    recStatus.textContent = 'Recording: 0 frames';
  }
});

// --- stats --------------------------------------------------------------------------------

function renderStats(fps: number, status: HandlerStatus): void {
  const rows: [string, string][] = [
    ['status', status],
    ['fps', fps.toFixed(0)],
    ['delegate', mediapipe.activeDelegate ?? '-'],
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
