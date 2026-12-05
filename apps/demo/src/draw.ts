import { FINGERS, FINGER_CHAINS, LANDMARK, midpoint } from 'hand-gestures';
import type {
  Hand,
  HandPointerEvent,
  PinchEvent,
  Point3,
  TwoFingerEvent,
  ZoomEvent,
} from 'hand-gestures';

/** Bones to draw: each finger chain plus the palm outline. */
const BONES: [number, number][] = [
  ...FINGERS.flatMap((f) => {
    const [a, b, c, d] = FINGER_CHAINS[f];
    const base: [number, number] = [f === 'thumb' ? LANDMARK.WRIST : a, a];
    return [base, [a, b], [b, c], [c, d]] as [number, number][];
  }),
  [LANDMARK.INDEX_MCP, LANDMARK.MIDDLE_MCP] as [number, number],
  [LANDMARK.MIDDLE_MCP, LANDMARK.RING_MCP] as [number, number],
  [LANDMARK.RING_MCP, LANDMARK.PINKY_MCP] as [number, number],
  [LANDMARK.WRIST, LANDMARK.PINKY_MCP] as [number, number],
].filter(([a, b]) => a !== b);

const COLORS = { left: '#f5a623', right: '#2f7de1' } as const;

/** Sizes the canvas to its CSS box at device pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement): void {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

/** Draws hands. Coordinates are normalized and already mirrored by the library. */
export function drawHands(ctx: CanvasRenderingContext2D, hands: readonly Hand[]): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const unit = Math.max(2, width / 400);
  for (const hand of hands) {
    const color = COLORS[hand.handedness];
    const px = hand.landmarks.map((p) => ({ x: p.x * width, y: p.y * height }));
    ctx.strokeStyle = color;
    ctx.lineWidth = unit;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of BONES) {
      ctx.moveTo(px[a]!.x, px[a]!.y);
      ctx.lineTo(px[b]!.x, px[b]!.y);
    }
    ctx.stroke();

    const fingers = hand.features?.fingers;
    px.forEach((p, i) => {
      const isTip = FINGERS.some((f) => FINGER_CHAINS[f][3] === i);
      const extended = FINGERS.some((f) => FINGER_CHAINS[f][3] === i && fingers?.[f].extended);
      ctx.fillStyle = isTip && extended ? '#ffffff' : color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isTip ? unit * 2.2 : unit * 1.4, 0, Math.PI * 2);
      ctx.fill();
    });

    const wrist = px[LANDMARK.WRIST]!;
    ctx.fillStyle = color;
    ctx.font = `${unit * 7}px system-ui, sans-serif`;
    ctx.fillText(`${hand.id} ${hand.handedness}`, wrist.x + unit * 3, wrist.y + unit * 8);
  }
}

/** What the demo knows about active gestures, updated from gesture events. */
export interface GestureView {
  readonly pinches: Map<string, PinchEvent>;
  readonly pointers: Map<string, HandPointerEvent>;
  readonly twoFingers: Map<string, TwoFingerEvent>;
  zoom?: ZoomEvent;
  readonly taps: { position: Point3; timestamp: number }[];
}

const TAP_MS = 400;

/** Draws active gestures over the hands: cursor, pinch point, two-finger center, zoom. */
export function drawGestures(ctx: CanvasRenderingContext2D, view: GestureView, now: number): void {
  const { width, height } = ctx.canvas;
  const unit = Math.max(2, width / 400);
  const px = (p: Point3) => ({ x: p.x * width, y: p.y * height });
  const circle = (p: Point3, r: number) => {
    const q = px(p);
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
  };
  ctx.lineWidth = unit;

  for (const e of view.pointers.values()) {
    ctx.strokeStyle = '#3ddc84';
    circle(e.position, unit * 6);
    ctx.stroke();
  }
  for (const e of view.twoFingers.values()) {
    ctx.strokeStyle = '#b388ff';
    const [a, b] = e.positions.map(px) as [{ x: number; y: number }, { x: number; y: number }];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    circle(e.center, unit * 4);
    ctx.stroke();
  }
  for (const e of view.pinches.values()) {
    ctx.fillStyle = `rgba(255, 64, 129, ${0.4 + 0.6 * e.strength})`;
    circle(e.position, unit * 5);
    ctx.fill();
  }
  if (view.zoom) {
    const [a, b] = view.zoom.hands.map((h) => {
      const f = h.features?.fingers;
      return f ? px(midpoint(f.thumb.tip, f.index.tip)) : undefined;
    });
    if (a && b) {
      ctx.strokeStyle = '#ffd54f';
      ctx.setLineDash([unit * 4, unit * 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const c = px(view.zoom.center);
    const deg = Math.round((view.zoom.rotation * 180) / Math.PI);
    ctx.fillStyle = '#ffd54f';
    ctx.font = `${unit * 8}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`×${view.zoom.scale.toFixed(2)}  ${deg}°`, c.x, c.y - unit * 6);
    ctx.textAlign = 'start';
  }
  // Taps fade out as an expanding ring.
  for (let i = view.taps.length - 1; i >= 0; i--) {
    const tap = view.taps[i]!;
    const age = (now - tap.timestamp) / TAP_MS;
    if (age >= 1 || age < 0) {
      view.taps.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${1 - age})`;
    circle(tap.position, unit * (4 + 12 * age));
    ctx.stroke();
  }
}
