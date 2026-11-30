export const BOARD_KEY = "rabids-board";
export const BOARDS_KEY = "rabids-boards";

export const PAGE_W = 2400;
export const PAGE_H = 1600;
export const PEN_SIZE = 3;
export const ERASER_RADIUS = 16;
export const PEN_COLORS = ["ink", "yellow", "red", "blue"] as const;

export type PenColor = (typeof PEN_COLORS)[number];
export type BoardColor = string;
export type Point = { x: number; y: number };
export type Stroke = { id: string; color: BoardColor; size: number; points: Point[]; fill?: BoardColor | null };
export type BoardText = { id: string; x: number; y: number; text: string };
export type BoardImage = { id: string; x: number; y: number; w: number; h: number };
export type ShapeKind = "rect" | "ellipse" | "arrow" | "line";
export type BoardShape = {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: BoardColor;
  fill: BoardColor | null;
};
export type Board = { strokes: Stroke[]; texts: BoardText[]; images: BoardImage[]; shapes: BoardShape[] };
export type BoardMeta = { id: string; title: string };
export type BoardFile = { active: string; boards: BoardMeta[] };
export type ItemRef = { kind: "stroke" | "shape" | "text" | "image"; id: string };
export type Box = { x: number; y: number; w: number; h: number };

const TEXT_W = 200;
const TEXT_H = 72;

export function emptyBoard(): Board {
  return { strokes: [], texts: [], images: [], shapes: [] };
}
const SHAPES: ShapeKind[] = ["rect", "ellipse", "arrow", "line"];

function openShape(kind: ShapeKind) {
  return kind === "arrow" || kind === "line";
}

// CSS zoom on a maximized window scales the screen, not the page coordinates.
export function pagePoint(
  clientX: number,
  clientY: number,
  matrix: { a: number; b: number; c: number; d: number; e: number; f: number },
): Point {
  const det = matrix.a * matrix.d - matrix.b * matrix.c;
  if (!det) return { x: clientX, y: clientY };
  const x = (matrix.d * (clientX - matrix.e) - matrix.c * (clientY - matrix.f)) / det;
  const y = (matrix.a * (clientY - matrix.f) - matrix.b * (clientX - matrix.e)) / det;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function parseColor(value: unknown): BoardColor {
  if (value === "ink" || value === "yellow" || value === "red" || value === "blue") return value;
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  throw new Error("board");
}

export function penPaint(color: string) {
  if (color === "yellow") return "#fcee0a";
  if (color === "red") return "#e23b3b";
  if (color === "blue") return "#3b82f6";
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return "var(--text)";
}

export function fittedSize(width: number, height: number) {
  if (!(width > 0) || !(height > 0)) throw new Error("board");
  const scale = Math.min(1, 360 / Math.max(width, height));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

function finite(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("board");
  return value;
}

function ident(value: unknown, seen: Set<string>) {
  if (typeof value !== "string" || !value || seen.has(value)) throw new Error("board");
  seen.add(value);
  return value;
}

function asRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("board");
  return value as Record<string, unknown>;
}

function parsePoint(value: unknown): Point {
  const point = asRecord(value);
  return { x: finite(point.x), y: finite(point.y) };
}

function parseStroke(value: unknown, seen: Set<string>): Stroke {
  const stroke = asRecord(value);
  const size = finite(stroke.size);
  if (size < 1 || size > 32) throw new Error("board");
  if (!Array.isArray(stroke.points) || stroke.points.length === 0) throw new Error("board");
  return {
    id: ident(stroke.id, seen),
    color: parseColor(stroke.color),
    size,
    points: stroke.points.map(parsePoint),
    fill: stroke.fill == null ? null : parseColor(stroke.fill),
  };
}

function parseShape(value: unknown, seen: Set<string>): BoardShape {
  const shape = asRecord(value);
  if (!SHAPES.includes(shape.kind as ShapeKind)) throw new Error("board");
  return {
    id: ident(shape.id, seen),
    kind: shape.kind as ShapeKind,
    x: finite(shape.x),
    y: finite(shape.y),
    w: finite(shape.w),
    h: finite(shape.h),
    color: parseColor(shape.color),
    fill: shape.fill == null ? null : parseColor(shape.fill),
  };
}

function parseText(value: unknown, seen: Set<string>): BoardText {
  const text = asRecord(value);
  if (typeof text.text !== "string") throw new Error("board");
  return { id: ident(text.id, seen), x: finite(text.x), y: finite(text.y), text: text.text };
}

function parseImage(value: unknown, seen: Set<string>): BoardImage {
  const image = asRecord(value);
  const w = finite(image.w);
  const h = finite(image.h);
  if (w < 1 || h < 1 || w > 2000 || h > 2000) throw new Error("board");
  return { id: ident(image.id, seen), x: finite(image.x), y: finite(image.y), w, h };
}

export function parseBoard(raw: string | null): Board {
  if (raw == null) return emptyBoard();
  const board = asRecord(JSON.parse(raw));
  if (!Array.isArray(board.strokes) || !Array.isArray(board.texts) || !Array.isArray(board.images)) {
    throw new Error("board");
  }
  if (board.shapes != null && !Array.isArray(board.shapes)) throw new Error("board");
  const strokes = new Set<string>();
  const texts = new Set<string>();
  const images = new Set<string>();
  const shapes = new Set<string>();
  return {
    strokes: board.strokes.map((item) => parseStroke(item, strokes)),
    texts: board.texts.map((item) => parseText(item, texts)),
    images: board.images.map((item) => parseImage(item, images)),
    shapes: (board.shapes ?? []).map((item) => parseShape(item, shapes)),
  };
}

export function shapeFrame(shape: BoardShape): BoardShape {
  if (openShape(shape.kind)) return shape;
  return {
    ...shape,
    x: Math.min(shape.x, shape.x + shape.w),
    y: Math.min(shape.y, shape.y + shape.h),
    w: Math.abs(shape.w),
    h: Math.abs(shape.h),
  };
}

export function arrowEnd(x: number, y: number, x2: number, y2: number, head = 16) {
  const angle = Math.atan2(y2 - y, x2 - x);
  const length = Math.hypot(x2 - x, y2 - y);
  const size = Math.min(head, length * 0.45);
  const shaft = Math.max(0, length - size * Math.cos(Math.PI * 0.18));
  return { x: x + Math.cos(angle) * shaft, y: y + Math.sin(angle) * shaft, size };
}

export function normalizeShape(shape: BoardShape): BoardShape | null {
  if (openShape(shape.kind)) return Math.hypot(shape.w, shape.h) >= 8 ? shape : null;
  const framed = shapeFrame(shape);
  return framed.w >= 4 && framed.h >= 4 ? framed : null;
}

export function shapeContains(shape: BoardShape, point: Point) {
  const framed = shapeFrame(shape);
  if (openShape(framed.kind) || framed.w <= 0 || framed.h <= 0) return false;
  if (framed.kind === "rect") {
    return point.x >= framed.x && point.x <= framed.x + framed.w && point.y >= framed.y && point.y <= framed.y + framed.h;
  }
  const rx = framed.w / 2;
  const ry = framed.h / 2;
  const dx = (point.x - (framed.x + rx)) / rx;
  const dy = (point.y - (framed.y + ry)) / ry;
  return dx * dx + dy * dy <= 1;
}

export function insidePolygon(points: Point[], point: Point) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    const crosses = a.y > point.y !== b.y > point.y;
    if (crosses && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function closedStroke(points: Point[]) {
  if (points.length < 4) return false;
  const start = points[0];
  const end = points[points.length - 1];
  return Math.hypot(start.x - end.x, start.y - end.y) <= 24;
}

function distanceToSegment(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

// ponytail: checks every segment. A spatial index is the next step if a board gets slow to erase.
export function hitsShape(shape: BoardShape, point: Point, radius: number) {
  if (openShape(shape.kind)) {
    return distanceToSegment(point, { x: shape.x, y: shape.y }, { x: shape.x + shape.w, y: shape.y + shape.h }) <= radius;
  }
  if (shape.fill && shapeContains(shape, point)) return true;
  const framed = shapeFrame(shape);
  if (framed.w <= 0 || framed.h <= 0) return false;
  if (framed.kind === "ellipse") {
    const rx = framed.w / 2;
    const ry = framed.h / 2;
    const nx = (point.x - (framed.x + rx)) / rx;
    const ny = (point.y - (framed.y + ry)) / ry;
    return Math.abs(Math.hypot(nx, ny) - 1) * Math.min(rx, ry) <= radius;
  }
  const x2 = framed.x + framed.w;
  const y2 = framed.y + framed.h;
  const around =
    point.x >= framed.x - radius && point.x <= x2 + radius && point.y >= framed.y - radius && point.y <= y2 + radius;
  const deep = point.x > framed.x + radius && point.x < x2 - radius && point.y > framed.y + radius && point.y < y2 - radius;
  return around && !deep;
}

export function hitsStroke(stroke: { points: Point[] }, point: Point, radius: number) {
  const points = stroke.points;
  if (points.length === 0) return false;
  for (let i = 0; i < points.length - 1; i++) {
    if (distanceToSegment(point, points[i], points[i + 1]) <= radius) return true;
  }
  const last = points[points.length - 1];
  return Math.hypot(point.x - last.x, point.y - last.y) <= radius;
}

export function zoomScroll(scroll: number, page: number, from: number, to: number) {
  return scroll + page * (to - from);
}

export function itemBox(board: Board, item: ItemRef, textSize?: (id: string) => { w: number; h: number }): Box | null {
  if (item.kind === "text") {
    const text = board.texts.find((entry) => entry.id === item.id);
    if (!text) return null;
    const size = textSize?.(text.id) ?? { w: TEXT_W, h: TEXT_H };
    return { x: text.x, y: text.y, w: size.w, h: size.h };
  }
  if (item.kind === "image") {
    const image = board.images.find((entry) => entry.id === item.id);
    return image ? { x: image.x, y: image.y, w: image.w, h: image.h } : null;
  }
  if (item.kind === "shape") {
    const shape = board.shapes.find((entry) => entry.id === item.id);
    if (!shape) return null;
    if (openShape(shape.kind)) {
      const x2 = shape.x + shape.w;
      const y2 = shape.y + shape.h;
      return {
        x: Math.min(shape.x, x2) - 8,
        y: Math.min(shape.y, y2) - 8,
        w: Math.abs(shape.w) + 16,
        h: Math.abs(shape.h) + 16,
      };
    }
    const framed = shapeFrame(shape);
    return { x: framed.x, y: framed.y, w: framed.w, h: framed.h };
  }
  const stroke = board.strokes.find((entry) => entry.id === item.id);
  if (!stroke) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of stroke.points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX - 6, y: minY - 6, w: Math.max(12, maxX - minX + 12), h: Math.max(12, maxY - minY + 12) };
}

export function boxesOverlap(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function hitItem(board: Board, point: Point, textSize?: (id: string) => { w: number; h: number }): ItemRef | null {
  for (let i = board.images.length - 1; i >= 0; i--) {
    const item = board.images[i];
    if (point.x >= item.x && point.x <= item.x + item.w && point.y >= item.y && point.y <= item.y + item.h) {
      return { kind: "image", id: item.id };
    }
  }
  for (let i = board.texts.length - 1; i >= 0; i--) {
    const item = board.texts[i];
    const size = textSize?.(item.id) ?? { w: TEXT_W, h: TEXT_H };
    if (point.x >= item.x && point.x <= item.x + size.w && point.y >= item.y && point.y <= item.y + size.h) {
      return { kind: "text", id: item.id };
    }
  }
  for (let i = board.shapes.length - 1; i >= 0; i--) {
    const item = board.shapes[i];
    if (hitsShape(item, point, 8) || (!openShape(item.kind) && shapeContains(item, point))) return { kind: "shape", id: item.id };
  }
  for (let i = board.strokes.length - 1; i >= 0; i--) {
    if (hitsStroke(board.strokes[i], point, 8)) return { kind: "stroke", id: board.strokes[i].id };
  }
  return null;
}

export function itemsInside(board: Board, box: Box): ItemRef[] {
  const area = {
    x: Math.min(box.x, box.x + box.w),
    y: Math.min(box.y, box.y + box.h),
    w: Math.abs(box.w),
    h: Math.abs(box.h),
  };
  const refs: ItemRef[] = [
    ...board.strokes.map((item) => ({ kind: "stroke" as const, id: item.id })),
    ...board.shapes.map((item) => ({ kind: "shape" as const, id: item.id })),
    ...board.texts.map((item) => ({ kind: "text" as const, id: item.id })),
    ...board.images.map((item) => ({ kind: "image" as const, id: item.id })),
  ];
  return refs.filter((item) => {
    if (item.kind === "stroke") {
      const stroke = board.strokes.find((entry) => entry.id === item.id);
      return stroke ? stroke.points.some((point) => point.x >= area.x && point.x <= area.x + area.w && point.y >= area.y && point.y <= area.y + area.h) : false;
    }
    const bounds = itemBox(board, item);
    return bounds ? boxesOverlap(area, bounds) : false;
  });
}

export function translate(board: Board, items: ItemRef[], dx: number, dy: number): Board {
  const has = (kind: ItemRef["kind"], id: string) => items.some((item) => item.kind === kind && item.id === id);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    strokes: board.strokes.map((item) =>
      has("stroke", item.id)
        ? { ...item, points: item.points.map((point) => ({ x: round(point.x + dx), y: round(point.y + dy) })) }
        : item,
    ),
    texts: board.texts.map((item) => (has("text", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
    images: board.images.map((item) => (has("image", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
    shapes: board.shapes.map((item) => (has("shape", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
  };
}

export function withoutItems(board: Board, items: ItemRef[]): Board {
  const has = (kind: ItemRef["kind"], id: string) => items.some((item) => item.kind === kind && item.id === id);
  return {
    strokes: board.strokes.filter((item) => !has("stroke", item.id)),
    texts: board.texts.filter((item) => !has("text", item.id)),
    images: board.images.filter((item) => !has("image", item.id)),
    shapes: board.shapes.filter((item) => !has("shape", item.id)),
  };
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function boardBodyKey(id: string) {
  return `${BOARD_KEY}:${id}`;
}

export function parseBoardFile(raw: string): BoardFile {
  const file = asRecord(JSON.parse(raw));
  if (typeof file.active !== "string" || !file.active || !Array.isArray(file.boards) || file.boards.length === 0) {
    throw new Error("board");
  }
  const seen = new Set<string>();
  const boards = file.boards.map((item) => {
    const board = asRecord(item);
    if (typeof board.id !== "string" || !board.id || typeof board.title !== "string" || seen.has(board.id)) throw new Error("board");
    seen.add(board.id);
    return { id: board.id, title: board.title };
  });
  if (!seen.has(file.active)) throw new Error("board");
  return { active: file.active, boards };
}

export function loadBoardBody(id: string, store: Store = localStorage): { board: Board; broken: boolean } {
  const raw = store.getItem(boardBodyKey(id));
  if (raw == null) return { board: emptyBoard(), broken: false };
  try {
    return { board: parseBoard(raw), broken: false };
  } catch {
    return { board: emptyBoard(), broken: true };
  }
}

// ponytail: localStorage tops out around 5 MB per key. One key per board, not one array of every drawing.
export function saveBoardBody(id: string, board: Board, store: Store = localStorage) {
  store.setItem(boardBodyKey(id), JSON.stringify(board));
}

export function saveBoardFile(file: BoardFile, store: Store = localStorage) {
  store.setItem(BOARDS_KEY, JSON.stringify(parseBoardFile(JSON.stringify(file))));
}

export function removeBoardBody(id: string, store: Store = localStorage) {
  store.removeItem(boardBodyKey(id));
}

// Null means some other board could not be read, so its images must stay.
export function imageIdsElsewhere(file: BoardFile, exceptId: string, store: Store = localStorage): Set<string> | null {
  const ids = new Set<string>();
  for (const entry of file.boards) {
    if (entry.id === exceptId) continue;
    const raw = store.getItem(boardBodyKey(entry.id));
    if (raw == null) continue;
    try {
      for (const image of parseBoard(raw).images) ids.add(image.id);
    } catch {
      return null;
    }
  }
  return ids;
}

export function loadBoards(store: Store = localStorage): { file: BoardFile; broken: boolean } {
  const raw = store.getItem(BOARDS_KEY);
  if (raw != null) {
    try {
      return { file: parseBoardFile(raw), broken: false };
    } catch {
      return { file: { active: "", boards: [] }, broken: true };
    }
  }
  const id = crypto.randomUUID();
  const file: BoardFile = { active: id, boards: [{ id, title: "" }] };
  const legacy = store.getItem(BOARD_KEY);
  try {
    if (legacy != null) {
      parseBoard(legacy);
      store.setItem(boardBodyKey(id), legacy);
    } else {
      store.setItem(boardBodyKey(id), JSON.stringify(emptyBoard()));
    }
    store.setItem(BOARDS_KEY, JSON.stringify(file));
    if (legacy != null) store.removeItem(BOARD_KEY);
  } catch {
    return { file, broken: true };
  }
  return { file, broken: false };
}
