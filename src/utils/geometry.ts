import { ComponentDefinition, PinDefinition, PlacedComponent } from '../types/electronics';

export const GRID_SIZE = 20;

export function snapToGrid(val: number): number {
  return Math.round(val / GRID_SIZE) * GRID_SIZE;
}

export function getPinWorldPosition(
  comp: PlacedComponent,
  def: ComponentDefinition,
  pin: PinDefinition
): { x: number; y: number } {
  const cx = def.width / 2;
  const cy = def.height / 2;
  const dx = pin.x - cx;
  const dy = pin.y - cy;
  const rad = ((comp.rotation % 360) * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));

  const rx = dx * cos - dy * sin + cx;
  const ry = dx * sin + dy * cos + cy;

  return {
    x: comp.x + rx,
    y: comp.y + ry,
  };
}

export function buildOrthogonalPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const midX = snapToGrid(x1 + dx / 2);
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  } else {
    const midY = snapToGrid(y1 + dy / 2);
    return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
  }
}
