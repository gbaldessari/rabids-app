import { arrowEnd, fittedSize, hitItem, hitsStroke, insidePolygon, normalizeShape, pagePoint, parseBoard, shapeContains, translate, zoomScroll } from "./board.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

function blows(raw: string) {
  try {
    parseBoard(raw);
    return false;
  } catch {
    return true;
  }
}

check(parseBoard(null).strokes.length === 0, "missing");
const board = parseBoard(
  JSON.stringify({
    strokes: [{ id: "s", color: "ink", size: 3, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], extra: true }],
    texts: [{ id: "t", x: 1, y: 2, text: "hola" }],
    images: [{ id: "i", x: 3, y: 4, w: 100, h: 50, src: "data:image/png;base64,aaaa" }],
  }),
);
check(board.strokes.length === 1 && board.texts[0].text === "hola" && board.shapes.length === 0, "kept");
check(board.images[0].w === 100 && Object.keys(board.images[0]).join() === "id,x,y,w,h", "image id only");
check(blows("{"), "broken");
check(
  blows(
    JSON.stringify({
      strokes: [
        { id: "s", color: "ink", size: 3, points: [{ x: 0, y: 0 }] },
        { id: "s", color: "red", size: 3, points: [{ x: 1, y: 1 }] },
      ],
      texts: [],
      images: [],
    }),
  ),
  "duplicate",
);
check(blows('{"strokes":[],"texts":[],"images":[{"id":"i","x":0,"y":0,"w":10,"h":10,"src":"data:x"}]}'.replace('"w":10', '"w":0')), "bad size");
check(hitsStroke({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }, { x: 50, y: 10 }, 12), "near");
check(!hitsStroke({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }, { x: 50, y: 10 }, 8), "far");
check(hitsStroke({ points: [{ x: 0, y: 0 }] }, { x: 3, y: 0 }, 4), "dot");
const big = fittedSize(1000, 500);
const small = fittedSize(40, 20);
check(big.w === 360 && big.h === 180, "cap");
check(small.w === 40 && small.h === 20, "keep");
const zoomed = pagePoint(1123, 618, { a: 1.3, b: 0, c: 0, d: 1.3, e: 396.1875, f: 152.84375 });
check(zoomed.x === 559.1 && zoomed.y === 357.8, "zoom");
const plain = pagePoint(110, 70, { a: 1, b: 0, c: 0, d: 1, e: 10, f: 20 });
check(plain.x === 100 && plain.y === 50, "plain");
const rect = { id: "r", kind: "rect" as const, x: 10, y: 10, w: 40, h: 20, color: "ink" as const, fill: null };
check(shapeContains(rect, { x: 20, y: 15 }) && !shapeContains(rect, { x: 0, y: 0 }), "rect");
const ellipse = { ...rect, kind: "ellipse" as const, fill: "red" as const };
check(shapeContains(ellipse, { x: 30, y: 20 }) && !shapeContains(ellipse, { x: 10, y: 10 }), "ellipse");
check(normalizeShape({ ...rect, w: -40, h: -20 })?.x === -30, "flip");
check(normalizeShape({ ...rect, kind: "arrow", w: 3, h: 0 }) === null, "short arrow");
const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
check(insidePolygon(square, { x: 5, y: 5 }) && !insidePolygon(square, { x: 15, y: 5 }), "polygon");
const withShape = parseBoard(
  JSON.stringify({
    strokes: [],
    texts: [],
    images: [],
    shapes: [{ id: "r", kind: "rect", x: 1, y: 2, w: 3, h: 4, color: "blue", fill: "yellow" }],
  }),
);
check(withShape.shapes[0].fill === "yellow" && withShape.shapes[0].kind === "rect", "shape");
const painted = parseBoard(
  JSON.stringify({
    strokes: [],
    texts: [],
    images: [],
    shapes: [{ id: "r", kind: "rect", x: 0, y: 0, w: 30, h: 20, color: "#ff8800", fill: null }],
  }),
);
check(painted.shapes[0].color === "#ff8800", "hex");
check(hitItem(painted, { x: 10, y: 10 })?.id === "r", "hit");
check(hitItem(painted, { x: 80, y: 80 }) === null, "miss");
const moved = translate(painted, [{ kind: "shape", id: "r" }], 5, -2);
check(moved.shapes[0].x === 5 && moved.shapes[0].y === -2, "move");
const tip = arrowEnd(0, 0, 100, 0);
check(tip.y === 0 && tip.x < 90 && tip.x > 80, "arrow");
const line = parseBoard(
  JSON.stringify({
    strokes: [],
    texts: [],
    images: [],
    shapes: [{ id: "l", kind: "line", x: 0, y: 0, w: 40, h: 0, color: "ink", fill: null }],
  }),
);
check(line.shapes[0].kind === "line", "line");
check(zoomScroll(100, 200, 1, 2) === 300, "zoom");
