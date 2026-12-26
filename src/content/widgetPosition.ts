export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type Dock = { edge: "left" | "right" | "top" | "bottom"; offset: number };
export type ChipSize = Size & { head: number; feet: number };

const inset = 8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function nearestDock(x: number, y: number, viewport: Size, chip: Size): Dock {
  const distances = { left: x, right: viewport.width - x, top: y, bottom: viewport.height - y };
  const edges = Object.keys(distances) as Dock["edge"][];
  const edge = edges.reduce((best, next) => distances[next] < distances[best] ? next : best);
  const side = edge === "left" || edge === "right";
  return { edge, offset: side ? y - chip.height / 2 : x - chip.width / 2 };
}

export function dragBox(x: number, y: number, chip: ChipSize, viewport: Size): Box {
  const { width, height } = chip;
  const right = viewport.width - width - inset;
  const bottom = viewport.height - height - inset - chip.feet;
  const top = Math.max(inset, Math.min(inset + chip.head, bottom));
  return { x: clamp(x, inset, right), y: clamp(y, top, bottom), width, height };
}

export function chipBox(dock: Dock, chip: ChipSize, viewport: Size): Box {
  const { edge, offset } = dock;
  return dragBox(
    edge === "left" ? 0 : edge === "right" ? viewport.width : offset,
    edge === "top" ? 0 : edge === "bottom" ? viewport.height : offset,
    chip, viewport
  );
}
// Keep the edge where the user dropped the chip and grow toward the page.
export function panelBox(dock: Dock, anchor: Box, panel: Size, viewport: Size): Box {
  const { width, height } = panel;
  const x = dock.edge === "left" ? anchor.x : dock.edge === "right" ? anchor.x + anchor.width - width
    : anchor.x + (anchor.width - width) / 2;
  const y = dock.edge === "top" ? inset : dock.edge === "bottom" ? viewport.height - height - inset
    : anchor.y - Math.min(62, height / 2) + anchor.height / 2;
  return {
    x: clamp(x, inset, viewport.width - width - inset),
    y: clamp(y, inset, viewport.height - height - inset),
    width, height
  };
}

export function noteBox(anchor: Box, chip: ChipSize, note: Size, viewport: Size) {
  const gap = 13;
  const left = anchor.x - gap - inset;
  const right = viewport.width - anchor.x - anchor.width - gap - inset;
  const above = anchor.y - chip.head - gap - inset;
  const below = viewport.height - anchor.y - anchor.height - chip.feet - gap - inset;
  const horizontal = Math.max(left, right) >= note.width;
  const side = horizontal ? (left >= right ? "left" : "right") : above > below ? "top" : "bottom";
  const maxHeight = horizontal ? viewport.height - 2 * inset :
    Math.max(90, above, below, (viewport.height - anchor.height) / 2 - gap - inset);
  const height = Math.min(note.height, maxHeight);
  const centerX = anchor.x + anchor.width * 0.71;
  const centerY = anchor.y + anchor.height / 2;
  const x = clamp(horizontal ? side === "left" ? anchor.x - note.width - gap : anchor.x + anchor.width + gap :
    centerX - note.width / 2, inset, viewport.width - note.width - inset);
  const y = clamp(horizontal ? centerY - height * 0.62 :
    side === "top" ? anchor.y - chip.head - gap - height : anchor.y + anchor.height + chip.feet + gap,
    inset, viewport.height - height - inset);
  return {
    side, x, y, maxHeight,
    tail: horizontal ? clamp(centerY - y, 16, height - 16) : clamp(centerX - x, 16, note.width - 16)
  };
}
