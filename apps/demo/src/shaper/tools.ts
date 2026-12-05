import type { ShapeKind } from './geometry';
import type { ConnectorKind } from './model';

export type Tool = 'select' | ShapeKind | 'fill' | 'eraser' | ConnectorKind;

export type CursorIcon = 'arrow' | 'plus' | 'brush' | 'eraser';

const SHAPES: readonly string[] = ['rect', 'rounded', 'circle', 'ellipse'];
const CONNECTORS: readonly string[] = ['line', 'arrow', 'double'];

export function isShapeTool(tool: Tool): tool is ShapeKind {
  return SHAPES.includes(tool);
}

export function isConnectorTool(tool: Tool): tool is ConnectorKind {
  return CONNECTORS.includes(tool);
}

export function cursorFor(tool: Tool): CursorIcon {
  if (tool === 'select') return 'arrow';
  if (tool === 'fill') return 'brush';
  if (tool === 'eraser') return 'eraser';
  return 'plus';
}

/** Palette order, with button labels. */
export const TOOLS: readonly { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Select' },
  { tool: 'rect', label: 'Rectangle' },
  { tool: 'rounded', label: 'Rounded rectangle' },
  { tool: 'circle', label: 'Circle' },
  { tool: 'ellipse', label: 'Ellipse' },
  { tool: 'line', label: 'Line' },
  { tool: 'arrow', label: 'Arrow' },
  { tool: 'double', label: 'Double arrow' },
  { tool: 'fill', label: 'Fill' },
  { tool: 'eraser', label: 'Eraser' },
];

export const FILL_COLORS: readonly { value: string; name: string }[] = [
  { value: '#bfdbfe', name: 'light blue' },
  { value: '#bbf7d0', name: 'light green' },
  { value: '#fecaca', name: 'light red' },
  { value: '#e5e7eb', name: 'light grey' },
  { value: '#e9d5ff', name: 'light purple' },
  { value: '#fed7aa', name: 'light orange' },
];
