import { FINGERS, FINGER_CHAINS, LANDMARK } from 'hand-gestures';
import type { Hand } from 'hand-gestures';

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
