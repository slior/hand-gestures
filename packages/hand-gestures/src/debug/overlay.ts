import type { ObjectFit, PixelPoint, Size } from '../coordinates';
import { toBox } from '../coordinates';
import { FINGERS, FINGER_CHAINS, LANDMARK, midpoint } from '../geometry';
import type { Point3 } from '../geometry';
import type {
  HandPointerEvent,
  PinchEvent,
  Pose,
  TwoFingerEvent,
  ZoomEvent,
} from '../gestures/types';
import type { Handler } from '../handler';
import type { Hand, Handedness, HandFrame } from '../types';

/** Options for {@link createDebugOverlay}. */
export interface DebugOverlayOptions {
  /**
   * How the video is fitted into the canvas box. Default: the computed `object-fit` of the
   * handler's video element, or `'fill'`.
   */
  readonly fit?: ObjectFit;
  /** Video size in pixels. Default: the handler's video element size. */
  readonly source?: Size;
  /** Colors per hand. Default: orange for left, blue for right. */
  readonly colors?: Readonly<Record<Handedness, string>>;
  /** Show the id, handedness and pose next to each hand. Default `true`. */
  readonly labels?: boolean;
  /** Show active gestures (pointer, pinch, two-finger, zoom, taps). Default `true`. */
  readonly gestures?: boolean;
}

/** A running overlay. */
export interface DebugOverlay {
  /** Stops drawing, removes its listeners and clears the canvas. */
  dispose(): void;
}

/** Bones to draw: each finger chain plus the palm outline. */
type Bone = readonly [number, number];
const PALM: readonly Bone[] = [
  [LANDMARK.INDEX_MCP, LANDMARK.MIDDLE_MCP],
  [LANDMARK.MIDDLE_MCP, LANDMARK.RING_MCP],
  [LANDMARK.RING_MCP, LANDMARK.PINKY_MCP],
  [LANDMARK.WRIST, LANDMARK.PINKY_MCP],
];
const BONES: readonly Bone[] = [
  ...FINGERS.flatMap((f) => {
    const [a, b, c, d] = FINGER_CHAINS[f];
    return [
      [f === 'thumb' ? LANDMARK.WRIST : a, a],
      [a, b],
      [b, c],
      [c, d],
    ] as const;
  }),
  ...PALM,
].filter(([a, b]) => a !== b);

const TIPS: ReadonlySet<number> = new Set(FINGERS.map((f) => FINGER_CHAINS[f][3]));
const DEFAULT_COLORS = { left: '#f5a623', right: '#2f7de1' } as const;
const TAP_MS = 400;

function fitCanvas(canvas: HTMLCanvasElement): void {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

/**
 * Draws hands and gestures of `handler` on `canvas` for development: landmarks, bones,
 * extended fingertips (white), hand ids, handedness, pose and active gestures. Lay the canvas
 * over the video element with the same CSS box.
 *
 * ```ts
 * import { createDebugOverlay } from 'hand-gestures/debug';
 * const overlay = createDebugOverlay(handler, canvas);
 * // later: overlay.dispose();
 * ```
 */
export function createDebugOverlay(
  handler: Handler,
  canvas: HTMLCanvasElement,
  options: DebugOverlayOptions = {},
): DebugOverlay {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('createDebugOverlay: canvas has no 2D context');
  const colors = options.colors ?? DEFAULT_COLORS;
  const showLabels = options.labels ?? true;
  const showGestures = options.gestures ?? true;

  const poses = new Map<string, Pose>();
  const pinches = new Map<string, PinchEvent>();
  const pointers = new Map<string, HandPointerEvent>();
  const twoFingers = new Map<string, TwoFingerEvent>();
  let zoom: ZoomEvent | undefined;
  const taps: { position: Point3; timestamp: number }[] = [];

  function project(): (p: Point3) => PixelPoint {
    const video = handler.video;
    const source =
      options.source ??
      (video && video.videoWidth > 0
        ? { width: video.videoWidth, height: video.videoHeight }
        : undefined);
    const fit =
      options.fit ??
      (video && typeof getComputedStyle === 'function'
        ? ((getComputedStyle(video).objectFit || 'fill') as ObjectFit)
        : 'fill');
    const box = { width: canvas.width, height: canvas.height };
    return (p) => toBox(p, box, source, fit);
  }

  function clear(): void {
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawHand(
    c: CanvasRenderingContext2D,
    hand: Hand,
    px: (p: Point3) => PixelPoint,
    unit: number,
  ): void {
    const color = colors[hand.handedness];
    const points = hand.landmarks.map(px);
    c.strokeStyle = color;
    c.lineWidth = unit;
    c.lineCap = 'round';
    c.beginPath();
    for (const [a, b] of BONES) {
      const pa = points[a];
      const pb = points[b];
      if (!pa || !pb) continue;
      c.moveTo(pa.x, pa.y);
      c.lineTo(pb.x, pb.y);
    }
    c.stroke();

    const fingers = hand.features?.fingers;
    const extendedTips = new Set<number>(
      FINGERS.filter((f) => fingers?.[f].extended).map((f) => FINGER_CHAINS[f][3]),
    );
    for (const [i, p] of points.entries()) {
      const tip = TIPS.has(i);
      c.fillStyle = extendedTips.has(i) ? '#ffffff' : color;
      c.beginPath();
      c.arc(p.x, p.y, tip ? unit * 2.2 : unit * 1.4, 0, Math.PI * 2);
      c.fill();
    }

    const wrist = points[LANDMARK.WRIST];
    if (showLabels && wrist) {
      c.fillStyle = color;
      c.font = `${unit * 7}px system-ui, sans-serif`;
      const pose = poses.get(hand.id);
      const label = `${hand.id} ${hand.handedness}${pose ? ` · ${pose}` : ''}`;
      c.fillText(label, wrist.x + unit * 3, wrist.y + unit * 8);
    }
  }

  function drawGestures(
    c: CanvasRenderingContext2D,
    px: (p: Point3) => PixelPoint,
    unit: number,
    now: number,
  ): void {
    const circle = (p: Point3, r: number) => {
      const q = px(p);
      c.beginPath();
      c.arc(q.x, q.y, r, 0, Math.PI * 2);
    };
    c.lineWidth = unit;
    for (const e of pointers.values()) {
      c.strokeStyle = '#3ddc84';
      circle(e.position, unit * 6);
      c.stroke();
    }
    for (const e of twoFingers.values()) {
      const a = px(e.positions[0]);
      const b = px(e.positions[1]);
      c.strokeStyle = '#b388ff';
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      circle(e.center, unit * 4);
      c.stroke();
    }
    for (const e of pinches.values()) {
      c.fillStyle = `rgba(255, 64, 129, ${0.4 + 0.6 * e.strength})`;
      circle(e.position, unit * 5);
      c.fill();
    }
    if (zoom) {
      const ends = zoom.hands.map((h) => {
        const f = h.features?.fingers;
        return f ? px(midpoint(f.thumb.tip, f.index.tip)) : undefined;
      });
      const [a, b] = ends;
      if (a && b) {
        c.strokeStyle = '#ffd54f';
        c.setLineDash([unit * 4, unit * 3]);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
        c.setLineDash([]);
      }
      const center = px(zoom.center);
      const degrees = Math.round((zoom.rotation * 180) / Math.PI);
      c.fillStyle = '#ffd54f';
      c.font = `${unit * 8}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.fillText(`×${zoom.scale.toFixed(2)}  ${degrees}°`, center.x, center.y - unit * 6);
      c.textAlign = 'start';
    }
    // Taps: an expanding ring that fades out.
    for (let i = taps.length - 1; i >= 0; i--) {
      const tap = taps[i];
      if (!tap) continue;
      const age = (now - tap.timestamp) / TAP_MS;
      if (age < 0 || age >= 1) {
        taps.splice(i, 1);
        continue;
      }
      c.strokeStyle = `rgba(255, 255, 255, ${1 - age})`;
      circle(tap.position, unit * (4 + 12 * age));
      c.stroke();
    }
  }

  function draw(frame: HandFrame): void {
    if (!ctx) return;
    fitCanvas(canvas);
    clear();
    const px = project();
    const unit = Math.max(2, canvas.width / 400);
    for (const hand of frame.hands) drawHand(ctx, hand, px, unit);
    if (showGestures) drawGestures(ctx, px, unit, frame.timestamp);
  }

  function forget(): void {
    poses.clear();
    pinches.clear();
    pointers.clear();
    twoFingers.clear();
    zoom = undefined;
    taps.length = 0;
  }

  const offs = [
    handler.on('frame', ({ frame }) => draw(frame)),
    handler.on('statuschange', ({ status }) => {
      if (status === 'stopped' || status === 'disposed') {
        forget();
        clear();
      }
    }),
    handler.on('handleave', ({ hand }) => poses.delete(hand.id)),
    handler.on('posechange', ({ hand, pose }) => poses.set(hand.id, pose)),
    handler.on('pinchstart', (e) => pinches.set(e.hand.id, e)),
    handler.on('pinchmove', (e) => pinches.set(e.hand.id, e)),
    handler.on('pinchend', (e) => pinches.delete(e.hand.id)),
    handler.on('pinchtap', (e) => taps.push({ position: e.position, timestamp: e.timestamp })),
    handler.on('pointerstart', (e) => pointers.set(e.hand.id, e)),
    handler.on('pointermove', (e) => pointers.set(e.hand.id, e)),
    handler.on('pointerend', (e) => pointers.delete(e.hand.id)),
    handler.on('twofingerstart', (e) => twoFingers.set(e.hand.id, e)),
    handler.on('twofingermove', (e) => twoFingers.set(e.hand.id, e)),
    handler.on('twofingerend', (e) => twoFingers.delete(e.hand.id)),
    handler.on('zoomstart', (e) => (zoom = e)),
    handler.on('zoom', (e) => (zoom = e)),
    handler.on('zoomend', () => (zoom = undefined)),
  ];

  return {
    dispose() {
      for (const off of offs) off();
      forget();
      clear();
    },
  };
}
