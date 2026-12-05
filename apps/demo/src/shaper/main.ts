import './style.css';
import { LowHysteresis, createHandler, isHandlerError, midpoint } from 'hand-gestures';
import type { Hand, Point3, TwoFingerEvent } from 'hand-gestures';
import { createDebugOverlay } from 'hand-gestures/debug';
import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
import { $, download, stamp } from '../shared/dom';
import { dist, resizeRotate, sub } from './geometry';
import type { Shape, Vec } from './geometry';
import { Diagram } from './model';
import { drawCursor, drawDiagram, toolIcon } from './render';
import { FILL_COLORS, TOOLS, cursorFor, isConnectorTool, isShapeTool } from './tools';
import type { Tool } from './tools';

// --- settings -------------------------------------------------------------------------------

/**
 * Edge of the camera frame that maps outside the screen, so the screen edges are reachable
 * without moving the hand out of view (as in the drawing app).
 */
const MARGIN = 0.1;
/** A connector pinch must move this far (screen pixels) before it counts as a drag. */
const DRAG_START = 15;
/**
 * Two fingers "together" (move a shape): the index–middle fingertip spread, in hand-scale
 * units, turns on below ON and off above OFF. Same values as the drawing app's eraser.
 */
const SPREAD_ON = 0.3;
const SPREAD_OFF = 0.4;
/**
 * Pinch tap limits. The library defaults (300 ms, 0.03) need a very quick, still pinch; with
 * smoothing delaying the release, a natural "click" pinch often takes longer. Shaper uses
 * taps for everything, so it accepts slower taps.
 */
const TAP_MAX_MS = 600;
const TAP_MAX_MOVEMENT = 0.05;

// --- elements -------------------------------------------------------------------------------

const board = $<HTMLCanvasElement>('board');
const cursors = $<HTMLCanvasElement>('cursors');
const video = $<HTMLVideoElement>('video');
const toggle = $<HTMLButtonElement>('toggle');
const toastEl = $('toast');
const placeholder = $('placeholder');
const help = $('help');
const tools = $('tools');
const boardCtx = board.getContext('2d')!;
const cursorCtx = cursors.getContext('2d')!;

// --- state ----------------------------------------------------------------------------------

const diagram = new Diagram();
let tool: Tool = 'select';
let fillColor = FILL_COLORS[0]!.value;

/** Hands in a single-hand pinch, and hands in a two-hand pinch. */
const pinching = new Set<string>();
const zooming = new Set<string>();
/** Per hand in the two-finger gesture: are the fingers held together? */
const together = new Map<string, LowHysteresis>();
/** Where each hand's cursor is, in screen pixels; rebuilt every frame. */
const handCursors = new Map<string, { pos: Vec; pinching: boolean }>();

/** A connector being dragged; `active` once it moved DRAG_START pixels. */
let drag:
  { hand: string; start: Vec; pos: Vec; from: string | undefined; active: boolean } | undefined;
/** Two-finger move of the selected shape, by one hand. */
let move: { hand: string; shape: string; from: Vec; x0: number; y0: number } | undefined;
/** Two-hand resize and rotate of the selected shape. */
let resize: { shape: Shape; v0: Vec } | undefined;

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

function onBoard(p: Vec): boolean {
  return document.elementFromPoint(p.x, p.y) === board;
}

// --- rendering ------------------------------------------------------------------------------

/** Sizes the canvas to the window at device pixel ratio. */
function fit(canvas: HTMLCanvasElement): number {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return dpr;
}

function render(): void {
  const dpr = fit(board);
  boardCtx.setTransform(1, 0, 0, 1, 0, 0);
  boardCtx.clearRect(0, 0, board.width, board.height);
  boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const from = drag?.from === undefined ? undefined : diagram.shape(drag.from);
  drawDiagram(boardCtx, diagram, {
    selection: true,
    drag: drag?.active && isConnectorTool(tool) ? { from, to: drag.pos, kind: tool } : undefined,
  });

  const cdpr = fit(cursors);
  cursorCtx.setTransform(cdpr, 0, 0, cdpr, 0, 0);
  cursorCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const { pos, pinching: p } of handCursors.values()) {
    drawCursor(cursorCtx, cursorFor(tool), pos, { pinching: p, tint: fillColor });
  }
  placeholder.hidden = !diagram.isEmpty || handler.status === 'running';
}

// --- actions --------------------------------------------------------------------------------

/** How long a message stays fully visible before it fades out, ms. */
const MESSAGE_MS = 1500;
const ERROR_MS = 2500;
/** Must match the `.toast` opacity transition in style.css. */
const FADE_MS = 1200;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Shows a message at the bottom of the screen, then fades it out slowly: a light blue box
 * for what a tool just did, a red one for errors. A new message replaces the current one.
 */
function toast(text: string, error = false): void {
  clearTimeout(fadeTimer);
  clearTimeout(hideTimer);
  toastEl.textContent = text;
  toastEl.classList.toggle('error', error);
  toastEl.classList.remove('fade');
  toastEl.hidden = false;
  fadeTimer = setTimeout(() => toastEl.classList.add('fade'), error ? ERROR_MS : MESSAGE_MS);
  hideTimer = setTimeout(() => (toastEl.hidden = true), (error ? ERROR_MS : MESSAGE_MS) + FADE_MS);
}

const toolName = (t: Tool) => TOOLS.find((x) => x.tool === t)?.label ?? t;
/** "Rectangle", "Ellipse", ... for messages. */
const shapeName = (s: Shape | undefined) => (s ? toolName(s.kind) : 'Shape');
const colorName = (value: string) => FILL_COLORS.find((c) => c.value === value)?.name ?? value;

/** Ends a move or resize in progress; it stays as one undo step. */
function endGestures(): void {
  const shape = move ? move.shape : resize?.shape.id;
  const what = move ? 'moved' : 'resized and rotated';
  move = undefined;
  resize = undefined;
  if (diagram.endEdit() && shape !== undefined) toast(`${shapeName(diagram.shape(shape))} ${what}`);
}

function setTool(next: Tool, announce = true): void {
  if (announce) toast(`Tool: ${toolName(next)}`);
  tool = next;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
    b.setAttribute('aria-pressed', String(b.dataset['tool'] === next));
  }
  if (!isConnectorTool(next)) drag = undefined;
  if (next !== 'select') endGestures();
}

function setFillColor(next: string): void {
  fillColor = next;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-color]')) {
    b.setAttribute('aria-pressed', String(b.dataset['color'] === next));
  }
}

function undo(): void {
  endGestures();
  toast(diagram.undo() ? 'Undone' : 'Nothing to undo');
}

function redo(): void {
  endGestures();
  toast(diagram.redo() ? 'Redone' : 'Nothing to redo');
}

function save(): void {
  const dpr = window.devicePixelRatio || 1;
  const out = document.createElement('canvas');
  out.width = Math.round(window.innerWidth * dpr);
  out.height = Math.round(window.innerHeight * dpr);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawDiagram(ctx, diagram, { selection: false });
  out.toBlob((blob) => {
    if (!blob) return;
    const name = `shaper-${stamp()}.png`;
    download(blob, name);
    toast(`Saved ${name}`);
  }, 'image/png');
}

/** A palette button was pressed (pinch tap or click). */
function press(el: HTMLElement): void {
  const t = el.dataset['tool'];
  const color = el.dataset['color'];
  if (t) setTool(t as Tool);
  else if (color) {
    setFillColor(color);
    setTool('fill', false);
    toast(`Tool: Fill, color ${colorName(color)}`);
  } else if (el.dataset['action'] === 'save') save();
}

function select(shape: Shape | undefined): void {
  const was = diagram.selected?.id;
  diagram.select(shape?.id);
  if (shape) {
    if (shape.id !== was) toast(`${shapeName(shape)} selected`);
  } else if (was !== undefined) toast('Selection cleared');
}

/** A pinch tap (or click) on the canvas: apply the active tool there. */
function applyTool(p: Vec): void {
  const shape = diagram.shapeNear(p);
  if (tool === 'select') select(shape);
  else if (isShapeTool(tool)) {
    diagram.add(tool, p);
    toast(`${toolName(tool)} placed`);
  } else if (tool === 'fill') {
    if (shape && diagram.fill(shape.id, fillColor)) {
      toast(`${shapeName(shape)} filled with ${colorName(fillColor)}`);
    } else if (shape) toast(`${shapeName(shape)} is already ${colorName(fillColor)}`);
    else toast('Fill: pinch tap a shape');
  } else if (tool === 'eraser') {
    // A shape under the point first, then a line, then a shape just outside the point: lines
    // end on borders, so a near-miss must not erase the shape instead of the line.
    const c = diagram.connectorAt(p);
    const target = diagram.shapeAt(p) ?? (c ? undefined : shape);
    if (target) {
      const lines = diagram.connectors.filter((x) => x.from === target.id || x.to === target.id);
      diagram.erase(target.id);
      const plural = lines.length === 1 ? 'line' : 'lines';
      toast(`${shapeName(target)} erased${lines.length ? ` with ${lines.length} ${plural}` : ''}`);
    } else if (c) {
      diagram.eraseConnector(c.id);
      toast(`${toolName(c.kind)} erased`);
    } else toast('Eraser: pinch tap a shape or line');
  }
  // Connector tools use pinch and drag, not a tap.
}

// Palette, built from TOOLS and FILL_COLORS.
const toolButtons = $('tool-buttons');
for (const { tool: t, label } of TOOLS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset['tool'] = t;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = toolIcon(t);
  toolButtons.append(b);
}
const swatches = $('swatches');
for (const c of FILL_COLORS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset['color'] = c.value;
  b.style.background = c.value;
  b.title = `Fill: ${c.name}`;
  b.setAttribute('aria-label', `Fill ${c.name}`);
  swatches.append(b);
}
setTool(tool, false);
setFillColor(fillColor);

/** The palette button under a point, if any. */
function paletteButton(p: Vec): HTMLButtonElement | undefined {
  const el = document.elementFromPoint(p.x, p.y)?.closest('button');
  return el && tools.contains(el) && !el.disabled ? el : undefined;
}

// Mouse and keyboard work too.
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  const button = target.closest('button');
  if (button && tools.contains(button)) {
    if (button !== toggle) press(button);
  } else if (target === board) applyTool({ x: event.clientX, y: event.clientY });
});
document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  if (mod && key === 'z' && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if (mod && key === 'y') {
    event.preventDefault();
    redo();
  } else if (event.key === 'Escape') {
    if (tool !== 'select' || drag) setTool('select');
  } else if (key === 'h' && !mod) {
    help.hidden = !help.hidden;
  }
});

// --- hand gestures --------------------------------------------------------------------------

const tracker = createMediaPipeTracker();
const handler = createHandler({
  tracker,
  video,
  gestures: {
    zoom: { deadzone: 0.03 },
    pinch: { tapMaxMs: TAP_MAX_MS, tapMaxMovement: TAP_MAX_MOVEMENT },
  },
});
createDebugOverlay(handler, $<HTMLCanvasElement>('preview-overlay'), { labels: false });

function resetHands(): void {
  endGestures();
  drag = undefined;
  pinching.clear();
  zooming.clear();
  together.clear();
  handCursors.clear();
}

handler.on('statuschange', ({ status }) => {
  const live = status === 'running' || status === 'paused';
  toggle.textContent = live ? 'Stop camera' : 'Start camera';
  toggle.disabled = status === 'starting';
  if (status !== 'running') resetHands();
});
handler.on('error', ({ error }) => toast(`${error.code}: ${error.message}`, true));

handler.on('handleave', ({ hand }) => {
  handCursors.delete(hand.id);
  pinching.delete(hand.id);
  together.delete(hand.id);
  if (drag?.hand === hand.id) drag = undefined;
  if (move?.hand === hand.id) endGestures();
});

// A pinch tap presses a palette button, or applies the tool on the canvas.
handler.on('pinchtap', (e) => {
  const pos = toScreenPx(e.position);
  const button = paletteButton(pos);
  if (button) {
    if (button === toggle) return; // starting and stopping the camera stays a click
    press(button);
  } else if (onBoard(pos)) applyTool(pos);
});

// Connectors: pinch on a shape, drag to another shape, release. The mouse can drag too.

/** Starts a connector drag if a connector tool is active and `pos` is on the canvas. */
function dragStart(hand: string, pos: Vec): void {
  // Pinches over the palette, help or preview are taps on those, never connectors.
  if (!isConnectorTool(tool) || drag || !onBoard(pos)) return;
  drag = { hand, start: pos, pos, from: diagram.shapeNear(pos)?.id, active: false };
}

function dragMove(hand: string, pos: Vec): void {
  if (drag?.hand !== hand) return;
  drag.pos = pos;
  if (drag.active || dist(pos, drag.start) < DRAG_START) return;
  if (drag.from === undefined) {
    toast('Start the connector on a shape.', true);
    drag = undefined;
  } else {
    drag.active = true;
    const kind = isConnectorTool(tool) ? toolName(tool) : 'Line';
    toast(`${kind} from ${shapeName(diagram.shape(drag.from))}: drag to another shape`);
  }
}

function dragEnd(hand: string, pos: Vec, cancelled: boolean): void {
  if (drag?.hand !== hand) return;
  const d = drag;
  drag = undefined;
  // A quick tap never became a drag; a cancelled pinch (lost hand, two-hand pinch) is dropped.
  if (!d.active || cancelled || d.from === undefined || !isConnectorTool(tool)) return;
  const target = diagram.shapeNear(pos);
  if (!target || target.id === d.from || !diagram.connect(d.from, target.id, tool)) {
    toast('A connector must end on another shape.', true);
  } else {
    toast(
      `${toolName(tool)} connected: ${shapeName(diagram.shape(d.from))} to ${shapeName(target)}`,
    );
  }
}

handler.on('pinchstart', (e) => {
  pinching.add(e.hand.id);
  const pos = toScreenPx(e.position);
  // Select tool: any pinch on a shape selects it at once, however long it is held. (Empty
  // canvas deselects only on a tap, so the first hand of a two-hand resize keeps the
  // selection.)
  if (tool === 'select' && !diagram.editing && onBoard(pos)) {
    const shape = diagram.shapeNear(pos);
    if (shape) select(shape);
  }
  dragStart(e.hand.id, pos);
});
handler.on('pinchmove', (e) => dragMove(e.hand.id, toScreenPx(e.position)));
handler.on('pinchend', (e) => {
  pinching.delete(e.hand.id);
  dragEnd(e.hand.id, toScreenPx(e.position), e.cancelled);
});

board.addEventListener('pointerdown', (e) => {
  if (e.button === 0) dragStart('mouse', { x: e.clientX, y: e.clientY });
});
window.addEventListener('pointermove', (e) => dragMove('mouse', { x: e.clientX, y: e.clientY }));
window.addEventListener('pointerup', (e) =>
  dragEnd('mouse', { x: e.clientX, y: e.clientY }, false),
);

// Two fingers held together: move the selected shape (Select tool only).
function updateMove(e: TwoFingerEvent): void {
  const id = e.hand.id;
  let h = together.get(id);
  if (!h) {
    h = new LowHysteresis(SPREAD_ON, SPREAD_OFF);
    together.set(id, h);
  }
  const on = h.update(e.spread, e.timestamp);
  const pos = toScreenPx(e.center);
  if (move?.hand === id) {
    if (!on || tool !== 'select') {
      endGestures();
      return;
    }
    const d = sub(pos, move.from);
    diagram.update(move.shape, { x: move.x0 + d.x, y: move.y0 + d.y });
    return;
  }
  const selected = diagram.selected;
  if (move || !on || tool !== 'select' || !selected || !diagram.beginEdit()) return;
  move = { hand: id, shape: selected.id, from: pos, x0: selected.x, y0: selected.y };
  toast(`Moving ${shapeName(selected)}`);
}
handler.on('twofingerstart', updateMove);
handler.on('twofingermove', updateMove);
handler.on('twofingerend', (e) => {
  together.delete(e.hand.id);
  if (move?.hand === e.hand.id) endGestures();
});

// Two-hand pinch: resize and rotate the selected shape (Select tool only). Measured in screen
// space from zoomstart, so the shape follows the hands without a jump from the dead zone.
handler.on('zoomstart', (e) => {
  for (const hand of e.hands) zooming.add(hand.id);
  const a = pinchPoint(e.hands[0]);
  const b = pinchPoint(e.hands[1]);
  const selected = diagram.selected;
  if (!a || !b || tool !== 'select' || !selected || !diagram.beginEdit()) return;
  resize = { shape: selected, v0: sub(b, a) };
  toast(`Resizing and rotating ${shapeName(selected)}`);
});
handler.on('zoom', (e) => {
  const a = pinchPoint(e.hands[0]);
  const b = pinchPoint(e.hands[1]);
  if (!resize || !a || !b) return;
  diagram.update(resize.shape.id, resizeRotate(resize.shape, resize.v0, sub(b, a)));
});
handler.on('zoomend', (e) => {
  for (const hand of e.hands) zooming.delete(hand.id);
  if (resize) endGestures();
});

/** Every tracked hand gets a cursor, every frame, gesture or not. */
handler.on('frame', ({ frame }) => {
  handCursors.clear();
  for (const hand of frame.hands) {
    const f = hand.features?.fingers;
    if (!f) continue;
    const pinch = pinching.has(hand.id) || zooming.has(hand.id);
    // The cursor sits between the thumb and index tips, where a pinch lands, so it does not
    // jump when the fingers close. Two fingers: between the index and middle tips.
    const p: Point3 =
      !pinch && together.has(hand.id)
        ? midpoint(f.index.tip, f.middle.tip)
        : midpoint(f.thumb.tip, f.index.tip);
    handCursors.set(hand.id, { pos: toScreenPx(p), pinching: pinch });
  }
});

// --- loop and start -------------------------------------------------------------------------

function loop(): void {
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

toggle.addEventListener('click', async () => {
  if (handler.status === 'running' || handler.status === 'paused') {
    handler.stop();
    return;
  }
  try {
    await handler.start();
  } catch (error) {
    toast(
      isHandlerError(error, 'permission-denied')
        ? 'Camera permission was denied. Allow it in the browser and try again.'
        : String(error),
      true,
    );
  }
});
