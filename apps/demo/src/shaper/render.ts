import { arrowhead, borderPoint, cornerRadius } from './geometry';
import type { Shape, Vec } from './geometry';
import type { ConnectorKind, Diagram } from './model';
import type { CursorIcon, Tool } from './tools';

const INK = '#111827';
const ACCENT = '#2f7de1';
const ERROR = '#dc2626';

function tracePath(ctx: CanvasRenderingContext2D, s: Pick<Shape, 'kind' | 'w' | 'h'>): void {
  const a = s.w / 2;
  const b = s.h / 2;
  ctx.beginPath();
  if (s.kind === 'circle' || s.kind === 'ellipse') ctx.ellipse(0, 0, a, b, 0, 0, Math.PI * 2);
  else if (s.kind === 'rounded') ctx.roundRect(-a, -b, s.w, s.h, cornerRadius(s));
  else ctx.rect(-a, -b, s.w, s.h);
}

/** Draws in the shape's own frame: origin at its centre, axes along its sides. */
function inShape(ctx: CanvasRenderingContext2D, s: Shape, draw: () => void): void {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  draw();
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape): void {
  inShape(ctx, s, () => {
    tracePath(ctx, s);
    if (s.fill) {
      ctx.fillStyle = s.fill;
      ctx.fill();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

function drawHead(ctx: CanvasRenderingContext2D, from: Vec, tip: Vec): void {
  const [p, q, r] = arrowhead(from, tip);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(q.x, q.y);
  ctx.lineTo(r.x, r.y);
  ctx.closePath();
  ctx.fill();
}

export function drawConnector(
  ctx: CanvasRenderingContext2D,
  a: Vec,
  b: Vec,
  kind: ConnectorKind,
  color = INK,
): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  if (kind === 'arrow' || kind === 'double') drawHead(ctx, a, b);
  if (kind === 'double') drawHead(ctx, b, a);
}

function drawSelection(ctx: CanvasRenderingContext2D, s: Shape): void {
  inShape(ctx, s, () => {
    const pad = 6;
    ctx.beginPath();
    ctx.rect(-s.w / 2 - pad, -s.h / 2 - pad, s.w + 2 * pad, s.h + 2 * pad);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

export interface Drag {
  readonly from: Shape | undefined;
  readonly to: Vec;
  readonly kind: ConnectorKind;
}

/** Shapes, then connectors on top (so they stay visible over filled shapes). */
export function drawDiagram(
  ctx: CanvasRenderingContext2D,
  diagram: Diagram,
  options: { selection: boolean; drag?: Drag | undefined },
): void {
  for (const s of diagram.shapes) drawShape(ctx, s);
  for (const c of diagram.connectors) {
    const ends = diagram.ends(c);
    if (ends) drawConnector(ctx, ends[0], ends[1], c.kind);
  }
  const selected = diagram.selected;
  if (options.selection && selected) drawSelection(ctx, selected);
  const drag = options.drag;
  if (drag) {
    // Rubber band: from the start shape's border to the cursor; red when off a shape.
    const start = drag.from ? borderPoint(drag.from, drag.to) : drag.to;
    ctx.setLineDash([8, 6]);
    drawConnector(ctx, start, drag.to, drag.kind, drag.from ? ACCENT : ERROR);
    ctx.setLineDash([]);
  }
}

// --- cursors --------------------------------------------------------------------------------

/** Fills and outlines the current path so the cursor shows on any background. */
function paint(ctx: CanvasRenderingContext2D, fill: string): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Draws a tool cursor with its hotspot at `pos`; a dot marks a pinch. */
export function drawCursor(
  ctx: CanvasRenderingContext2D,
  icon: CursorIcon,
  pos: Vec,
  options: { pinching: boolean; tint: string },
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  if (icon === 'arrow') {
    ctx.scale(1.4, 1.4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17);
    ctx.lineTo(4.5, 13);
    ctx.lineTo(7.5, 20);
    ctx.lineTo(10, 19);
    ctx.lineTo(7, 12.5);
    ctx.lineTo(12.5, 12.5);
    ctx.closePath();
    paint(ctx, INK);
  } else if (icon === 'plus') {
    for (const [w, color] of [
      [6, 'white'],
      [2, INK],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 12);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  } else if (icon === 'brush') {
    ctx.scale(1.3, 1.3);
    ctx.rotate(-Math.PI / 4);
    // Bristles (in the fill color), ferrule, handle; the bristle tip is the hotspot.
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(3, -5, 9, -5);
    ctx.lineTo(9, 5);
    ctx.quadraticCurveTo(3, 5, 0, 0);
    paint(ctx, options.tint);
    ctx.beginPath();
    ctx.rect(9, -5, 5, 10);
    paint(ctx, '#9ca3af');
    ctx.beginPath();
    ctx.roundRect(14, -3, 18, 6, 3);
    paint(ctx, '#92400e');
  } else {
    ctx.scale(1.3, 1.3);
    ctx.rotate(-Math.PI / 4);
    // An eraser block; the hotspot is the middle of its rubber end.
    ctx.beginPath();
    ctx.roundRect(0, -7, 9, 14, 2);
    paint(ctx, '#f9a8d4');
    ctx.beginPath();
    ctx.roundRect(9, -7, 16, 14, 2);
    paint(ctx, '#93c5fd');
  }
  ctx.restore();
  if (options.pinching) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// --- palette icons --------------------------------------------------------------------------

const svg = (body: string) =>
  `<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const HEAD = (x: number, y: number, dir: 1 | -1) =>
  `<path d="M${x} ${y} l${-7 * dir} -4 v8 z" fill="currentColor" stroke="none"/>`;

/** Inline SVG icon for a palette button. */
export function toolIcon(tool: Tool): string {
  switch (tool) {
    case 'select':
      return svg(
        '<path d="M9 5 v19 l5 -4.5 l3.5 7.5 l3 -1.4 l-3.5 -7.3 h6.5 z" fill="currentColor"/>',
      );
    case 'rect':
      return svg('<rect x="4" y="8" width="24" height="16"/>');
    case 'rounded':
      return svg('<rect x="4" y="8" width="24" height="16" rx="5"/>');
    case 'circle':
      return svg('<circle cx="16" cy="16" r="10"/>');
    case 'ellipse':
      return svg('<ellipse cx="16" cy="16" rx="13" ry="8"/>');
    case 'line':
      return svg('<path d="M5 16 h22"/>');
    case 'arrow':
      return svg(`<path d="M5 16 h18"/>${HEAD(28, 16, 1)}`);
    case 'double':
      return svg(`<path d="M9 16 h14"/>${HEAD(28, 16, 1)}${HEAD(4, 16, -1)}`);
    case 'fill':
      return svg(
        '<path d="M6 26 q0 -5 5 -5 l3 3 q0 5 -8 2 z" fill="currentColor"/><path d="M13 20 l11 -13 l2 2 l-10 14"/>',
      );
    case 'eraser':
      return svg(
        '<path d="M5 20 l11 -11 l9 9 l-8 8 h-7 z"/><path d="M11 14 l9 9"/><path d="M17 26 h10"/>',
      );
  }
}
