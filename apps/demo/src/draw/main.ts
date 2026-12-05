import './style.css';
import { LowHysteresis, createHandler, isHandlerError, midpoint } from 'hand-gestures';
import type { Hand, Point3, TwoFingerEvent } from 'hand-gestures';
import { createDebugOverlay } from 'hand-gestures/debug';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
import { $, download, stamp } from '../shared/dom';
import { Dwell, HoldTimer } from './dwell';
import { Drawing } from './model';
import type { Stroke } from './model';
import { IDENTITY, canvasTransform, toWorld, zoomView } from './view';
import type { Vec, View } from './view';

// --- settings -------------------------------------------------------------------------------

const COLORS: readonly { value: string; name: string }[] = [
  { value: '#1f2937', name: 'black' },
  { value: '#e11d48', name: 'red' },
  { value: '#f59e0b', name: 'amber' },
  { value: '#16a34a', name: 'green' },
  { value: '#2563eb', name: 'blue' },
  { value: '#9333ea', name: 'purple' },
];
/** Brush width in screen pixels at zoom 1. */
const BRUSH = 6;
/** Eraser radius in screen pixels. */
const ERASER = 28;
/** Hover time to press a button with the pointer, ms. */
const DWELL_MS = 700;
/** Pinky up: hold this long to ask, then as long again to confirm. */
const CLEAR_ASK_MS = 1000;
const CLEAR_CONFIRM_MS = 1000;
/**
 * Eraser: index and middle fingers extended and held together. `spread` is the distance
 * between the two fingertips in hand-scale units (about 0.2 when touching, 0.5+ in a "V").
 * The eraser turns on below ERASER_SPREAD_ON and off above ERASER_SPREAD_OFF, so it does
 * not flicker near the threshold. The playground's Hands panel shows the live spread.
 */
const ERASER_SPREAD_ON = 0.3;
const ERASER_SPREAD_OFF = 0.4;
/**
 * Edge of the camera frame that maps outside the screen, so the screen edges are reachable
 * without moving the hand out of view.
 */
const MARGIN = 0.1;

// --- elements -------------------------------------------------------------------------------

const ink = $<HTMLCanvasElement>('ink');
const cursors = $<HTMLCanvasElement>('cursors');
const video = $<HTMLVideoElement>('video');
const toggle = $<HTMLButtonElement>('toggle');
const undoButton = $<HTMLButtonElement>('undo');
const pressure = $<HTMLInputElement>('pressure');
const confirmEl = $('confirm');
const confirmProgress = $<HTMLProgressElement>('confirm-progress');
const toastEl = $('toast');
const placeholder = $('placeholder');
const help = $('help');
const inkCtx = ink.getContext('2d')!;
const cursorCtx = cursors.getContext('2d')!;

// --- state ----------------------------------------------------------------------------------

const drawing = new Drawing();
let view: View = IDENTITY;
let color = COLORS[0]!.value;

type Mode = 'pointer' | 'pinch' | 'erase' | 'two-finger';
/** Where each hand's cursor is, in screen pixels, and what it is doing. */
const handCursors = new Map<string, { pos: Vec; mode: Mode; strength?: number }>();
/** Hands whose pinch started on the canvas, so it draws. */
const drawingHands = new Set<string>();
const dwell = new Dwell<HTMLElement>(DWELL_MS);
const pinkyHold = new HoldTimer();
/** Time the clear confirmation has been showing. */
const confirmHold = new HoldTimer();
/** Per hand: are the two extended fingers held together (eraser on)? */
const eraserOn = new Map<string, LowHysteresis>();
/** After a clear, wait for the pinky to go down before asking again. */
let pinkyLatched = false;
let zoom: { start: View; from: [Vec, Vec] } | undefined;
/**
 * Hands whose pinch was cancelled this frame. A cancelled pinch either lost its hand (then
 * `handleave` follows in the same frame: keep the stroke) or turned into a two-hand zoom
 * (no `handleave`: drop the stroke). Resolved on `handleave` or at the end of the frame.
 */
const cancelledPinches = new Set<string>();

// --- coordinates ----------------------------------------------------------------------------

/** Normalized camera position to screen pixels, with a margin so edges are reachable. */
function toScreenPx(p: Point3): Vec {
  const span = 1 - 2 * MARGIN;
  return {
    x: ((p.x - MARGIN) / span) * window.innerWidth,
    y: ((p.y - MARGIN) / span) * window.innerHeight,
  };
}

function pinchPoint(hand: Hand): Vec | undefined {
  const f = hand.features?.fingers;
  return f ? toScreenPx(midpoint(f.thumb.tip, f.index.tip)) : undefined;
}

function onCanvas(p: Vec): boolean {
  return document.elementFromPoint(p.x, p.y) === ink;
}

// --- rendering ------------------------------------------------------------------------------

/** Sizes the canvas to the window at device pixel ratio; `resized` means it was cleared. */
function fit(canvas: HTMLCanvasElement): { dpr: number; resized: boolean } {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width === w && canvas.height === h) return { dpr, resized: false };
  canvas.width = w;
  canvas.height = h;
  return { dpr, resized: true };
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const pts = stroke.points;
  const first = pts[0];
  if (!first) return;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, first.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Quadratic curves through segment midpoints, each with its own width.
  let from = first as Vec;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const next = pts[i + 1];
    const to = next ? { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 } : p;
    ctx.lineWidth = p.w;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(p.x, p.y, to.x, to.y);
    ctx.stroke();
    from = to;
  }
}

let renderedVersion = -1;
let renderedView: View | undefined;

function renderInk(force = false): void {
  const { dpr, resized } = fit(ink);
  const unchanged = drawing.version === renderedVersion && view === renderedView;
  if (!force && !resized && unchanged) return;
  renderedVersion = drawing.version;
  renderedView = view;
  inkCtx.setTransform(1, 0, 0, 1, 0, 0);
  inkCtx.clearRect(0, 0, ink.width, ink.height);
  inkCtx.setTransform(...canvasTransform(view, dpr));
  inkCtx.lineCap = 'round';
  inkCtx.lineJoin = 'round';
  for (const stroke of drawing.strokes) drawStroke(inkCtx, stroke);
  for (const stroke of drawing.activeStrokes) drawStroke(inkCtx, stroke);
  undoButton.disabled = !drawing.canUndo;
}

function renderCursors(now: number): void {
  const { dpr } = fit(cursors);
  cursorCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cursorCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const { pos, mode, strength } of handCursors.values()) {
    cursorCtx.beginPath();
    if (mode === 'erase') {
      cursorCtx.arc(pos.x, pos.y, ERASER, 0, Math.PI * 2);
      cursorCtx.strokeStyle = '#6b7280';
      cursorCtx.lineWidth = 2;
      cursorCtx.setLineDash([6, 4]);
      cursorCtx.stroke();
      cursorCtx.setLineDash([]);
    } else if (mode === 'two-finger') {
      // Fingers apart: a small hollow square, so the user sees the eraser is not on.
      cursorCtx.rect(pos.x - 6, pos.y - 6, 12, 12);
      cursorCtx.strokeStyle = '#6b7280';
      cursorCtx.lineWidth = 2;
      cursorCtx.stroke();
    } else if (mode === 'pinch') {
      // The brush's screen size: ink width is set in world units as screen width / scale.
      const radius = (brushWidth(strength ?? 1) * view.scale) / 2;
      cursorCtx.arc(pos.x, pos.y, Math.max(3, radius), 0, Math.PI * 2);
      cursorCtx.fillStyle = color;
      cursorCtx.fill();
    } else {
      cursorCtx.arc(pos.x, pos.y, 10, 0, Math.PI * 2);
      cursorCtx.strokeStyle = color;
      cursorCtx.lineWidth = 3;
      cursorCtx.stroke();
    }
  }
  // Dwell progress ring around the pointer that hovers a button.
  const progress = dwell.progress(now);
  const pointer = primaryPointer();
  if (progress > 0 && pointer) {
    cursorCtx.beginPath();
    cursorCtx.arc(pointer.x, pointer.y, 18, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    cursorCtx.strokeStyle = '#2f7de1';
    cursorCtx.lineWidth = 4;
    cursorCtx.stroke();
  }
}

/** The pointer that presses buttons: the pointing hand with the lowest id, for stability. */
function primaryPointer(): Vec | undefined {
  const ids = [...handCursors.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const id of ids) {
    const c = handCursors.get(id);
    if (c?.mode === 'pointer') return c.pos;
  }
  return undefined;
}

// --- actions --------------------------------------------------------------------------------

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string): void {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2500);
}

function setColor(next: string): void {
  color = next;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.palette button')) {
    b.setAttribute('aria-pressed', String(b.dataset['color'] === next));
  }
}

function undo(): void {
  if (drawing.undo()) toast('Undone');
}

function clearCanvas(): void {
  if (drawing.isEmpty) return;
  drawingHands.clear();
  drawing.clear();
  toast('Cleared. Hover Undo to bring it back.');
}

function save(): void {
  renderInk(true);
  // Paper background, so the PNG is not transparent.
  const out = document.createElement('canvas');
  out.width = ink.width;
  out.height = ink.height;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fafaf7';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(ink, 0, 0);
  out.toBlob((blob) => {
    if (!blob) return;
    const name = `drawing-${stamp()}.png`;
    download(blob, name);
    toast(`Saved ${name}`);
  }, 'image/png');
}

const ACTIONS: Record<string, () => void> = { undo, save, clear: clearCanvas };

function isDisabled(el: HTMLElement): boolean {
  return el instanceof HTMLButtonElement && el.disabled;
}

function press(el: HTMLElement): void {
  const action = el.dataset['action'];
  if (action) ACTIONS[action]?.();
  else if (el.dataset['color']) setColor(el.dataset['color']);
}

// Palette, built from COLORS.
const palette = $('palette');
for (const c of COLORS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset['color'] = c.value;
  b.dataset['dwell'] = '';
  b.style.background = c.value;
  b.setAttribute('aria-label', c.name);
  palette.append(b);
}
setColor(color);

// Mouse and keyboard work too.
document.addEventListener('click', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-dwell]');
  if (el) press(el);
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    undo();
  } else if (event.key === '0') {
    view = IDENTITY;
    zoom = undefined; // a zoom in progress would jump back to its start view
  } else if (event.key.toLowerCase() === 'h') {
    help.hidden = !help.hidden;
  }
});

// --- hand gestures --------------------------------------------------------------------------

const tracker = createMediaPipeTracker();
const handler = createHandler({
  tracker,
  video,
  gestures: { zoom: { deadzone: 0.03 } },
});
createDebugOverlay(handler, $<HTMLCanvasElement>('preview-overlay'), { labels: false });

function brushWidth(strength: number): number {
  const screen = pressure.checked ? BRUSH * (0.4 + strength) : BRUSH;
  return screen / view.scale;
}

/** Forgets timing state, so a pause or stop never counts as holding a pose. */
function resetHolds(): void {
  pinkyHold.reset();
  confirmHold.reset();
  dwell.reset();
  confirmEl.hidden = true;
  for (const b of document.querySelectorAll('.hover')) b.classList.remove('hover');
}

handler.on('statuschange', ({ status }) => {
  const live = status === 'running' || status === 'paused';
  toggle.textContent = live ? 'Stop camera' : 'Start camera';
  toggle.disabled = status === 'starting';
  placeholder.hidden = live || !drawing.isEmpty;
  if (status !== 'running') resetHolds();
  if (status === 'stopped') {
    // stop() ends every pinch (cancelled) before its handleave: keep those strokes.
    for (const id of cancelledPinches) drawing.end(id);
    cancelledPinches.clear();
    handCursors.clear();
  }
});
handler.on('error', ({ error }) => toast(`${error.code}: ${error.message}`));

handler.on('handleave', ({ hand }) => {
  handCursors.delete(hand.id);
  // The hand was lost mid-stroke: keep what was drawn.
  if (cancelledPinches.delete(hand.id)) drawing.end(hand.id);
});

// Point: cursor only.
handler.on('pointerstart', (e) =>
  handCursors.set(e.hand.id, { pos: toScreenPx(e.position), mode: 'pointer' }),
);
handler.on('pointermove', (e) =>
  handCursors.set(e.hand.id, { pos: toScreenPx(e.position), mode: 'pointer' }),
);
handler.on('pointerend', (e) => {
  if (handCursors.get(e.hand.id)?.mode === 'pointer') handCursors.delete(e.hand.id);
});

// Pinch: draw, unless the pinch started over the toolbar or another panel.
handler.on('pinchstart', (e) => {
  const pos = toScreenPx(e.position);
  handCursors.set(e.hand.id, { pos, mode: 'pinch', strength: e.strength });
  if (!onCanvas(pos)) return;
  drawingHands.add(e.hand.id);
  placeholder.hidden = true;
  drawing.begin(e.hand.id, color, { ...toWorld(view, pos), w: brushWidth(e.strength) });
});
handler.on('pinchmove', (e) => {
  const pos = toScreenPx(e.position);
  handCursors.set(e.hand.id, { pos, mode: 'pinch', strength: e.strength });
  if (!drawingHands.has(e.hand.id)) return;
  drawing.extend(e.hand.id, { ...toWorld(view, pos), w: brushWidth(e.strength) }, 2 / view.scale);
});
handler.on('pinchend', (e) => {
  handCursors.delete(e.hand.id);
  if (!drawingHands.delete(e.hand.id)) return;
  if (e.cancelled) cancelledPinches.add(e.hand.id);
  else drawing.end(e.hand.id);
});

// A pinch tap on a button presses it, like a click.
handler.on('pinchtap', (e) => {
  const pos = toScreenPx(e.position);
  const el = document.elementFromPoint(pos.x, pos.y)?.closest<HTMLElement>('[data-dwell]');
  if (el && !isDisabled(el)) press(el);
});

// Index and middle fingers held together: erase. Spread apart ("V"): just a cursor.
function updateEraser(e: TwoFingerEvent): void {
  const id = e.hand.id;
  let together = eraserOn.get(id);
  if (!together) {
    together = new LowHysteresis(ERASER_SPREAD_ON, ERASER_SPREAD_OFF);
    eraserOn.set(id, together);
  }
  const was = together.active;
  const erasing = together.update(e.spread, e.timestamp);
  if (erasing && !was) drawing.beginErase(id);
  if (!erasing && was) drawing.endErase(id);
  const pos = toScreenPx(e.center);
  handCursors.set(id, { pos, mode: erasing ? 'erase' : 'two-finger' });
  if (erasing && onCanvas(pos)) drawing.erase(id, toWorld(view, pos), ERASER / view.scale);
}
handler.on('twofingerstart', updateEraser);
handler.on('twofingermove', updateEraser);
handler.on('twofingerend', (e) => {
  handCursors.delete(e.hand.id);
  eraserOn.delete(e.hand.id);
  drawing.endErase(e.hand.id);
});

// Two-hand pinch: zoom, rotate and pan. Measured in screen space from zoomstart, so the
// canvas follows the hands exactly (no jump from the library's dead zone).
handler.on('zoomstart', (e) => {
  const a = pinchPoint(e.hands[0]);
  const b = pinchPoint(e.hands[1]);
  if (a && b) zoom = { start: view, from: [a, b] };
});
handler.on('zoom', (e) => {
  const a = pinchPoint(e.hands[0]);
  const b = pinchPoint(e.hands[1]);
  if (!zoom || !a || !b) return;
  const [a0, b0] = zoom.from;
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const angle0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const from = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const to = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  view = zoomView(zoom.start, from, to, d0 > 0 ? d / d0 : 1, angle - angle0);
  for (const [hand, pos] of [
    [e.hands[0], a],
    [e.hands[1], b],
  ] as const) {
    handCursors.set(hand.id, { pos, mode: 'pinch' });
  }
});
handler.on('zoomend', (e) => {
  zoom = undefined;
  for (const hand of e.hands) handCursors.delete(hand.id);
});

/**
 * Only the pinky raised, index, middle and ring fingers curled. Not one of the library's
 * poses (it reports `unknown`), so it is read from the finger features directly. The thumb
 * is ignored: a tucked thumb is often reported half-extended.
 */
function pinkyUp(hand: Hand): boolean {
  const f = hand.features?.fingers;
  return (
    f !== undefined &&
    f.pinky.extended &&
    !f.index.extended &&
    !f.middle.extended &&
    !f.ring.extended
  );
}

/** Pinky hold (clear) and hover-to-press, checked once per frame. */
handler.on('frame', ({ frame }) => {
  const t = frame.timestamp;
  // Pinches cancelled without losing the hand became a zoom: drop their strokes.
  for (const id of cancelledPinches) drawing.cancel(id);
  cancelledPinches.clear();

  // Pinky up: ask after 1 s, clear after the question was shown for another 1 s; lowering
  // the pinky cancels. The confirmation time counts only while the question is visible.
  const pinky = pinkyHold.update(frame.hands.some(pinkyUp), t);
  if (pinky === undefined) pinkyLatched = false;
  const asking = pinky !== undefined && !pinkyLatched && !drawing.isEmpty && pinky >= CLEAR_ASK_MS;
  const shown = confirmHold.update(asking, t);
  confirmEl.hidden = shown === undefined;
  if (shown !== undefined) {
    confirmProgress.value = Math.min(1, shown / CLEAR_CONFIRM_MS);
    if (shown >= CLEAR_CONFIRM_MS) {
      clearCanvas();
      pinkyLatched = true;
      confirmHold.reset();
      confirmEl.hidden = true;
    }
  }

  // Hover a button with the pointer to press it.
  const pointer = primaryPointer();
  const hovered = pointer
    ? (document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('[data-dwell]') ??
      undefined)
    : undefined;
  for (const b of document.querySelectorAll('.hover')) b.classList.remove('hover');
  hovered?.classList.add('hover');
  // A disabled button is not a dwell target, so it can be pressed once it is enabled.
  const pressed = dwell.update(hovered && !isDisabled(hovered) ? hovered : undefined, t);
  if (pressed) press(pressed);
});

// --- loop and start -------------------------------------------------------------------------

function loop(now: number): void {
  renderInk();
  renderCursors(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.addEventListener('resize', () => renderInk(true));

toggle.addEventListener('click', async () => {
  if (handler.status === 'running' || handler.status === 'paused') {
    handler.stop();
    handCursors.clear();
    drawingHands.clear();
    return;
  }
  try {
    await handler.start();
  } catch (error) {
    toast(
      isHandlerError(error, 'permission-denied')
        ? 'Camera permission was denied. Allow it in the browser and try again.'
        : String(error),
    );
  }
});
