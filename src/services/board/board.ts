import { pinFirst } from "../../commons/order";
import { disk } from "../store/store";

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
export type BoardFill = { id: string; color: BoardColor; loops: Point[][] };
export type Board = { strokes: Stroke[]; texts: BoardText[]; images: BoardImage[]; shapes: BoardShape[]; fills: BoardFill[] };
export type BoardMeta = { id: string; title: string; pinned?: boolean };
export type BoardFile = { active: string; boards: BoardMeta[] };
export type ItemRef = { kind: "stroke" | "shape" | "text" | "image"; id: string };
export type Box = { x: number; y: number; w: number; h: number };

const TEXT_W = 200;
const TEXT_H = 72;

export function emptyBoard(): Board {
  return { strokes: [], texts: [], images: [], shapes: [], fills: [] };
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

export function imageScale(width: number, height: number, scale: number) {
  const longest = Math.max(width, height);
  if (!(longest > 0) || !(scale > 0)) return { w: Math.max(1, Math.round(width)), h: Math.max(1, Math.round(height)) };
  const next = Math.min(2000, Math.max(24, longest * scale));
  const factor = next / longest;
  return { w: Math.max(1, Math.round(width * factor)), h: Math.max(1, Math.round(height * factor)) };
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
  if (board.fills != null && !Array.isArray(board.fills)) throw new Error("board");
  const strokes = new Set<string>();
  const texts = new Set<string>();
  const images = new Set<string>();
  const shapes = new Set<string>();
  const fills = new Set<string>();
  return {
    strokes: board.strokes.map((item) => parseStroke(item, strokes)),
    texts: board.texts.map((item) => parseText(item, texts)),
    images: board.images.map((item) => parseImage(item, images)),
    shapes: (board.shapes ?? []).map((item) => parseShape(item, shapes)),
    fills: (board.fills ?? []).map((item) => parseFill(item, fills)),
  };
}

function parseFill(value: unknown, seen: Set<string>): BoardFill {
  const fill = asRecord(value);
  if (!Array.isArray(fill.loops) || fill.loops.length === 0) throw new Error("board");
  return {
    id: ident(fill.id, seen),
    color: parseColor(fill.color),
    loops: fill.loops.map((loop) => {
      if (!Array.isArray(loop) || loop.length < 3) throw new Error("board");
      return loop.map(parsePoint);
    }),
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

type Contour = {
  kind: "stroke" | "shape";
  id: string;
  z: number;
  points: Point[];
  box: Box;
  filled: boolean;
  holds: (point: Point) => boolean;
  path: () => string;
};

function boxOf(points: Point[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function boxInside(inner: Box, outer: Box) {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

function pointsPath(points: Point[]) {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) path += ` L ${points[i].x} ${points[i].y}`;
  return `${path} Z`;
}

function ellipsePoints(shape: BoardShape) {
  const framed = shapeFrame(shape);
  const rx = framed.w / 2;
  const ry = framed.h / 2;
  const cx = framed.x + rx;
  const cy = framed.y + ry;
  const steps = 128;
  const points: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry });
  }
  return points;
}

function rectPoints(shape: BoardShape) {
  const framed = shapeFrame(shape);
  return [
    { x: framed.x, y: framed.y },
    { x: framed.x + framed.w, y: framed.y },
    { x: framed.x + framed.w, y: framed.y + framed.h },
    { x: framed.x, y: framed.y + framed.h },
  ];
}

function contoursOf(board: Board) {
  const contours: Contour[] = [];
  board.strokes.forEach((stroke, index) => {
    if (!closedStroke(stroke.points)) return;
    const points = stroke.points;
    contours.push({
      kind: "stroke",
      id: stroke.id,
      z: index,
      points,
      box: boxOf(points),
      filled: stroke.fill != null,
      holds: (point) => insidePolygon(points, point),
      path: () => pointsPath(points),
    });
  });
  const base = board.strokes.length;
  board.shapes.forEach((shape, index) => {
    if (shape.kind !== "rect" && shape.kind !== "ellipse") return;
    const framed = shapeFrame(shape);
    if (framed.w <= 0 || framed.h <= 0) return;
    const points = shape.kind === "ellipse" ? ellipsePoints(shape) : rectPoints(shape);
    contours.push({
      kind: "shape",
      id: shape.id,
      z: base + index,
      points,
      box: boxOf(points),
      filled: shape.fill != null,
      holds: (point) => shapeContains(shape, point),
      path: () => pointsPath(points),
    });
  });
  return contours;
}

// ponytail: an ellipse is 128 samples and a stroke is inside when every vertex is. A bulge between vertices needs a clip.
function covers(outer: Contour, inner: Contour) {
  return outer !== inner && boxInside(inner.box, outer.box) && inner.points.every((point) => outer.holds(point));
}

function directHoles(contours: Contour[], target: Contour) {
  const inside = contours.filter((item) => covers(target, item) && !covers(item, target));
  return inside.filter((item) => !inside.some((other) => covers(other, item)));
}

function leafContour(contours: Contour[], point: Point) {
  const hit = contours.filter((item) => item.holds(point));
  if (hit.length === 0) return null;
  const leaves = hit.filter((item) => !hit.some((other) => covers(item, other)));
  const pool = leaves.length > 0 ? leaves : hit;
  let best = pool[0];
  for (const item of pool) if (item.z >= best.z) best = item;
  return best;
}

export function fillTarget(board: Board, point: Point) {
  const leaf = leafContour(contoursOf(board), point);
  return leaf ? { kind: leaf.kind, id: leaf.id } : null;
}

export function fillHoleIds(board: Board, kind: "stroke" | "shape", id: string) {
  const contours = contoursOf(board);
  const target = contours.find((item) => item.kind === kind && item.id === id);
  if (!target) return [];
  return directHoles(contours, target).map((item) => item.id);
}

export function fillRegions(board: Board) {
  const regions = new Map<string, string>();
  if (!board.strokes.some((item) => item.fill != null) && !board.shapes.some((item) => item.fill != null)) return regions;
  const contours = contoursOf(board);
  if (contours.length < 2) return regions;
  for (const target of contours) {
    if (!target.filled) continue;
    const holes = directHoles(contours, target);
    if (holes.length === 0) continue;
    regions.set(`${target.kind}:${target.id}`, [target.path(), ...holes.map((item) => item.path())].join(" "));
  }
  return regions;
}

export function loopsPath(loops: Point[][]) {
  return loops.map((loop) => pointsPath(loop)).join(" ");
}

export function insideLoops(loops: Point[][], point: Point) {
  if (loops.length === 0 || !insidePolygon(loops[0], point)) return false;
  for (let i = 1; i < loops.length; i++) if (insidePolygon(loops[i], point)) return false;
  return true;
}

export function hitsFill(fill: BoardFill, point: Point, radius: number) {
  if (insideLoops(fill.loops, point)) return true;
  for (const loop of fill.loops) {
    for (let i = 0; i < loop.length; i++) {
      if (distanceToSegment(point, loop[i], loop[(i + 1) % loop.length]) <= radius) return true;
    }
  }
  return false;
}

// ponytail: the face is a 1px raster of the ink. A real clip is the next step if a board gets slow to fill.
export function fillFace(board: Board, point: Point) {
  const inks: { points: Point[]; close: boolean }[] = [];
  for (const stroke of board.strokes) {
    if (stroke.points.length < 2) continue;
    inks.push({ points: stroke.points, close: closedStroke(stroke.points) });
  }
  for (const shape of board.shapes) {
    if (shape.kind === "line" || shape.kind === "arrow") {
      inks.push({
        points: [
          { x: shape.x, y: shape.y },
          { x: shape.x + shape.w, y: shape.y + shape.h },
        ],
        close: false,
      });
      continue;
    }
    const framed = shapeFrame(shape);
    if (framed.w <= 0 || framed.h <= 0) continue;
    inks.push({ points: shape.kind === "ellipse" ? ellipsePoints(shape) : rectPoints(shape), close: true });
  }
  if (inks.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ink of inks) {
    for (const spot of ink.points) {
      minX = Math.min(minX, spot.x);
      minY = Math.min(minY, spot.y);
      maxX = Math.max(maxX, spot.x);
      maxY = Math.max(maxY, spot.y);
    }
  }
  const pad = 4;
  if (point.x < minX - pad || point.y < minY - pad || point.x > maxX + pad || point.y > maxY + pad) return null;
  const ox = Math.floor(minX) - pad;
  const oy = Math.floor(minY) - pad;
  const w = Math.ceil(maxX) - ox + pad;
  const h = Math.ceil(maxY) - oy + pad;
  if (w < 3 || h < 3 || w * h > (PAGE_W + 16) * (PAGE_H + 16)) return null;
  const wall = new Uint8Array(w * h);
  const paint = new Uint8Array(w * h);
  const mark = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < w && y < h) wall[y * w + x] = 1;
  };
  const drawSeg = (a: Point, b: Point) => {
    let x = Math.round(a.x - ox);
    let y = Math.round(a.y - oy);
    const x1 = Math.round(b.x - ox);
    const y1 = Math.round(b.y - oy);
    const dx = Math.abs(x1 - x);
    const dy = Math.abs(y1 - y);
    const sx = x < x1 ? 1 : -1;
    const sy = y < y1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
      mark(x, y);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      const stepX = e2 > -dy;
      const stepY = e2 < dx;
      if (stepX) {
        err -= dy;
        x += sx;
      }
      if (stepY) {
        if (stepX) mark(x, y);
        err += dx;
        y += sy;
      }
    }
  };
  for (const ink of inks) {
    for (let i = 0; i < ink.points.length - 1; i++) drawSeg(ink.points[i], ink.points[i + 1]);
    if (ink.close) drawSeg(ink.points[ink.points.length - 1], ink.points[0]);
  }
  const index = (x: number, y: number) => y * w + x;
  let sx = Math.round(point.x - ox);
  let sy = Math.round(point.y - oy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  if (wall[index(sx, sy)]) {
    let found = false;
    for (let radius = 1; radius <= 8 && !found; radius++) {
      for (let y = sy - radius; y <= sy + radius && !found; y++) {
        for (let x = sx - radius; x <= sx + radius; x++) {
          if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || wall[index(x, y)]) continue;
          sx = x;
          sy = y;
          found = true;
          break;
        }
      }
    }
    if (!found) return null;
  }
  const stack = [index(sx, sy)];
  paint[stack[0]] = 1;
  let leaked = false;
  while (stack.length > 0) {
    const cursor = stack.pop()!;
    const x = cursor % w;
    const y = (cursor - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) leaked = true;
    const neighbors = [cursor - 1, cursor + 1, cursor - w, cursor + w];
    if (x === 0) neighbors[0] = -1;
    if (x === w - 1) neighbors[1] = -1;
    if (y === 0) neighbors[2] = -1;
    if (y === h - 1) neighbors[3] = -1;
    for (const next of neighbors) {
      if (next < 0 || next >= wall.length || wall[next] || paint[next]) continue;
      paint[next] = 1;
      stack.push(next);
    }
  }
  if (leaked) return null;
  const filled = paint.slice();
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const cursor = y * w + x;
      if (!wall[cursor] || filled[cursor]) continue;
      const near =
        filled[cursor - 1] ||
        filled[cursor + 1] ||
        filled[cursor - w] ||
        filled[cursor + w] ||
        filled[cursor - w - 1] ||
        filled[cursor - w + 1] ||
        filled[cursor + w - 1] ||
        filled[cursor + w + 1];
      if (near) paint[cursor] = 1;
    }
  }
  const loops = boundaryLoops(paint, w, h, ox, oy);
  if (loops.length === 0) return null;
  loops.sort((a, b) => polygonArea(b) - polygonArea(a));
  const outer = loops[0];
  const holes = loops.slice(1).filter((loop) => insidePolygon(outer, loop[0]));
  return [outer, ...holes].map((loop) => simplifyLoop(loop, 0.35));
}

function polygonArea(points: Point[]) {
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += points[j].x * points[i].y - points[i].x * points[j].y;
  }
  return Math.abs(sum) / 2;
}

function simplifyLoop(points: Point[], epsilon: number) {
  if (points.length < 4) return points;
  const open = simplifyOpen(points.concat([points[0]]), epsilon);
  if (open.length > 1 && open[0].x === open[open.length - 1].x && open[0].y === open[open.length - 1].y) open.pop();
  return open.length >= 3 ? open : points;
}

function simplifyOpen(points: Point[], epsilon: number): Point[] {
  let max = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], start, end);
    if (distance > max) {
      max = distance;
      index = i;
    }
  }
  if (max <= epsilon) return [start, end];
  const left = simplifyOpen(points.slice(0, index + 1), epsilon);
  const right = simplifyOpen(points.slice(index), epsilon);
  return left.slice(0, -1).concat(right);
}

function boundaryLoops(paint: Uint8Array, w: number, h: number, ox: number, oy: number) {
  const next = new Map<string, string>();
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    next.set(`${x1},${y1}`, `${x2},${y2}`);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!paint[y * w + x]) continue;
      if (x === 0 || !paint[y * w + x - 1]) add(x, y + 1, x, y);
      if (x === w - 1 || !paint[y * w + x + 1]) add(x + 1, y, x + 1, y + 1);
      if (y === 0 || !paint[(y - 1) * w + x]) add(x, y, x + 1, y);
      if (y === h - 1 || !paint[(y + 1) * w + x]) add(x + 1, y + 1, x, y + 1);
    }
  }
  const loops: Point[][] = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const loop: Point[] = [];
    let cursor = start;
    let guard = next.size + 1;
    while (next.has(cursor) && guard-- > 0) {
      const [x, y] = cursor.split(",").map(Number);
      loop.push({ x: ox + x, y: oy + y });
      const following = next.get(cursor)!;
      next.delete(cursor);
      cursor = following;
      if (cursor === start) break;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

export function paintAt(board: Board, point: Point, color: BoardColor, id: string) {
  const fills = board.fills ?? [];
  const hit = [...fills].reverse().find((item) => insideLoops(item.loops, point));
  if (hit) {
    return {
      ...board,
      fills: hit.color === color ? fills.filter((item) => item.id !== hit.id) : fills.map((item) => (item.id === hit.id ? { ...item, color } : item)),
    };
  }
  const loops = fillFace(board, point);
  if (!loops) return board;
  return { ...board, fills: [...fills, { id, color, loops }] };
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

// ponytail: a fill goes with the selection when it sits inside the box of the selected ink, so a fill of an
// unselected shape inside that box goes too. Tie each fill to its contours if that shows up.
export function fillsWith(board: Board, items: ItemRef[]): Set<string> {
  const boxes = items
    .filter((item) => item.kind === "stroke" || item.kind === "shape")
    .map((item) => itemBox(board, item))
    .filter((box): box is Box => box !== null);
  if (boxes.length === 0) return new Set();
  const left = Math.min(...boxes.map((box) => box.x)) - PEN_SIZE;
  const top = Math.min(...boxes.map((box) => box.y)) - PEN_SIZE;
  const right = Math.max(...boxes.map((box) => box.x + box.w)) + PEN_SIZE;
  const bottom = Math.max(...boxes.map((box) => box.y + box.h)) + PEN_SIZE;
  return new Set(
    (board.fills ?? [])
      .filter((fill) => fill.loops.every((loop) => loop.every((p) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom)))
      .map((fill) => fill.id),
  );
}

export function translate(board: Board, items: ItemRef[], dx: number, dy: number): Board {
  const has = (kind: ItemRef["kind"], id: string) => items.some((item) => item.kind === kind && item.id === id);
  const round = (value: number) => Math.round(value * 10) / 10;
  const fills = fillsWith(board, items);
  return {
    strokes: board.strokes.map((item) =>
      has("stroke", item.id)
        ? { ...item, points: item.points.map((point) => ({ x: round(point.x + dx), y: round(point.y + dy) })) }
        : item,
    ),
    texts: board.texts.map((item) => (has("text", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
    images: board.images.map((item) => (has("image", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
    shapes: board.shapes.map((item) => (has("shape", item.id) ? { ...item, x: round(item.x + dx), y: round(item.y + dy) } : item)),
    fills: (board.fills ?? []).map((item) =>
      fills.has(item.id)
        ? { ...item, loops: item.loops.map((loop) => loop.map((point) => ({ x: round(point.x + dx), y: round(point.y + dy) }))) }
        : item,
    ),
  };
}

export function withoutItems(board: Board, items: ItemRef[]): Board {
  const has = (kind: ItemRef["kind"], id: string) => items.some((item) => item.kind === kind && item.id === id);
  const fills = fillsWith(board, items);
  return {
    strokes: board.strokes.filter((item) => !has("stroke", item.id)),
    texts: board.texts.filter((item) => !has("text", item.id)),
    images: board.images.filter((item) => !has("image", item.id)),
    shapes: board.shapes.filter((item) => !has("shape", item.id)),
    fills: (board.fills ?? []).filter((item) => !fills.has(item.id)),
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
    if (board.pinned != null && typeof board.pinned !== "boolean") throw new Error("board");
    seen.add(board.id);
    const meta: BoardMeta = { id: board.id, title: board.title };
    if (board.pinned === true) meta.pinned = true;
    return meta;
  });
  if (!seen.has(file.active)) throw new Error("board");
  return { active: file.active, boards: pinFirst(boards) };
}

export function loadBoardBody(id: string, store: Store = disk): { board: Board; broken: boolean } {
  const raw = store.getItem(boardBodyKey(id));
  if (raw == null) return { board: emptyBoard(), broken: false };
  try {
    return { board: parseBoard(raw), broken: false };
  } catch {
    return { board: emptyBoard(), broken: true };
  }
}

// ponytail: one file per board, not one array of every drawing. A multi-megabyte board rewrites that file on each pause.
export function saveBoardBody(id: string, board: Board, store: Store = disk) {
  store.setItem(boardBodyKey(id), JSON.stringify(board));
}

export function saveBoardFile(file: BoardFile, store: Store = disk) {
  store.setItem(BOARDS_KEY, JSON.stringify(parseBoardFile(JSON.stringify(file))));
}

export function removeBoardBody(id: string, store: Store = disk) {
  store.removeItem(boardBodyKey(id));
}

// Null means some other board could not be read, so its images must stay.
export function imageIdsElsewhere(file: BoardFile, exceptId: string, store: Store = disk): Set<string> | null {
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

export function loadBoards(store: Store = disk): { file: BoardFile; broken: boolean } {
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
