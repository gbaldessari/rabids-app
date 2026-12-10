import { arrowEnd, BOARD_KEY, BOARDS_KEY, boardBodyKey, emptyBoard, fillFace, fillHoleIds, fillRegions, fillTarget, fittedSize,
  imageScale, hitItem, hitsStroke, imageIdsElsewhere, insideLoops, insidePolygon, loadBoardBody, loadBoards, normalizeShape, pagePoint, paintAt, parseBoard, parseBoardFile, saveBoardBody, saveBoardFile, shapeContains, translate, withoutItems, zoomScroll } from "./board.ts";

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
const grown = imageScale(100, 50, 30);
const shrunk = imageScale(100, 50, 0.1);
check(grown.w === 2000 && grown.h === 1000, "grow");
check(shrunk.w === 24 && shrunk.h === 12, "shrink");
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

function sheet(shapes: object[] = [], strokes: object[] = []) {
  return { strokes, texts: [], images: [], shapes } as unknown as ReturnType<typeof emptyBoard>;
}

function loop(id: string, cx: number, cy: number, r: number) {
  const points = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  points.push(points[0]);
  return { id, color: "ink", size: 3, points, fill: null };
}

function disk(id: string, x: number, y: number, d: number, fill: string | null = null) {
  return { id, kind: "ellipse", x, y, w: d, h: d, color: "ink", fill };
}

const rings = sheet([disk("o", 0, 0, 200), disk("m", 20, 20, 160), disk("i", 50, 50, 100)]);
check(fillTarget(rings, { x: 100, y: 15 })?.id === "o", "ellipse ring");
check(fillTarget(rings, { x: 100, y: 35 })?.id === "m", "ellipse mid");
check(fillTarget(rings, { x: 100, y: 100 })?.id === "i", "ellipse center");
check(fillHoleIds(rings, "shape", "o").join() === "m", "direct hole");
check(fillHoleIds(rings, "shape", "m").join() === "i", "inner hole");
const ringPainted = sheet([disk("o", 0, 0, 200, "red"), disk("m", 20, 20, 160), disk("i", 50, 50, 100)]);
check((fillRegions(ringPainted).get("shape:o")?.match(/Z/g) ?? []).length === 2, "ring path");
const pen = sheet([], [loop("big", 100, 100, 80), loop("small", 100, 100, 30)]);
check(fillTarget(pen, { x: 100, y: 40 })?.id === "big", "pen ring");
check(fillTarget(pen, { x: 100, y: 100 })?.id === "small", "pen center");
check(fillHoleIds(pen, "stroke", "big").join() === "small", "pen hole");
const penPainted = sheet([], [loop("big", 100, 100, 80), loop("small", 100, 100, 30)].map((item) => (item.id === "big" ? { ...item, fill: "red" } : item)));
check((fillRegions(penPainted).get("stroke:big")?.match(/Z/g) ?? []).length === 2, "pen ring path");
check(fillTarget(sheet([disk("a", 0, 0, 100), disk("b", 40, 0, 100)]), { x: 70, y: 50 })?.id === "b", "overlap");
const overlap = sheet([disk("a", 0, 0, 100), disk("b", 40, 0, 100)]);
const lens = fillFace(overlap, { x: 70, y: 50 });
check(!!lens && insidePolygon(lens[0], { x: 70, y: 50 }) && !insidePolygon(lens[0], { x: 20, y: 50 }) && !insidePolygon(lens[0], { x: 120, y: 50 }), "lens");
check(Math.min(...lens![0].map((point) => point.y)) < 8, "lens edge");
const crescent = fillFace(overlap, { x: 20, y: 50 });
check(!!crescent && insidePolygon(crescent[0], { x: 20, y: 50 }) && !insidePolygon(crescent[0], { x: 70, y: 50 }), "crescent");
const ringFace = fillFace(rings, { x: 100, y: 15 });
check(!!ringFace && ringFace.length > 1 && insideLoops(ringFace, { x: 100, y: 15 }) && !insideLoops(ringFace, { x: 100, y: 100 }), "ring face");
const paintedLens = paintAt(overlap, { x: 70, y: 50 }, "red", "f1");
check(paintedLens.fills.length === 1 && insideLoops(paintedLens.fills[0].loops, { x: 70, y: 50 }), "paint lens");
check(paintAt(paintedLens, { x: 70, y: 50 }, "red", "f2").fills.length === 0, "toggle lens");

function penLoop(id: string, cx: number, cy: number, r: number) {
  const points = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i / 48) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return { id, color: "ink", size: 3, points, fill: null };
}

const penCross = sheet([], [penLoop("a", 50, 50, 40), penLoop("b", 90, 50, 40)]);
const penLens = fillFace(penCross, { x: 70, y: 50 });
check(!!penLens && insidePolygon(penLens[0], { x: 70, y: 50 }) && !insidePolygon(penLens[0], { x: 30, y: 50 }), "pen lens");
const penBox = sheet(
  [],
  [
    { id: "a", color: "ink", size: 3, points: [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 80 }], fill: null },
    { id: "b", color: "ink", size: 3, points: [{ x: 80, y: 80 }, { x: 0, y: 80 }, { x: 0, y: 0 }], fill: null },
  ],
);
const penSquare = fillFace(penBox, { x: 40, y: 40 });
check(!!penSquare && insidePolygon(penSquare[0], { x: 40, y: 40 }) && !insidePolygon(penSquare[0], { x: 200, y: 200 }), "pen square");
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
const filled = { ...painted, fills: [{ id: "f", color: "red", loops: [[{ x: 2, y: 2 }, { x: 28, y: 2 }, { x: 28, y: 18 }]] }] };
const picked = [{ kind: "shape" as const, id: "r" }];
check(translate(filled, picked, 5, -2).fills[0].loops[0][0].x === 7, "fill moves");
check(withoutItems(filled, picked).fills.length === 0, "fill deleted");
check(translate(filled, [], 5, -2).fills[0].loops[0][0].x === 2, "fill stays");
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

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    removeItem: (key: string) => map.delete(key),
  };
}

function blowsFile(raw: string) {
  try {
    parseBoardFile(raw);
    return false;
  } catch {
    return true;
  }
}

check(blowsFile('{"active":"a","boards":[]}'), "empty list");
check(blowsFile('{"active":"nope","boards":[{"id":"a","title":""}]}'), "missing active");
check(blowsFile('{"active":"a","boards":[{"id":"a","title":""},{"id":"a","title":"otra"}]}'), "duplicate board");
const pinned = parseBoardFile(
  '{"active":"b","boards":[{"id":"a","title":"uno"},{"id":"b","title":"dos","pinned":true},{"id":"c","title":"tres","pinned":false}]}',
);
check(pinned.boards.map((item) => item.id).join() === "b,a,c", "pinned first");
check(pinned.boards[0].pinned === true && pinned.boards[1].pinned !== true, "pin flag");
check(blowsFile('{"active":"a","boards":[{"id":"a","title":"","pinned":"x"}]}'), "bad pin");

const legacy = memory();
legacy.setItem(BOARD_KEY, JSON.stringify({ strokes: [], texts: [{ id: "t", x: 1, y: 2, text: "hola" }], images: [] }));
const migrated = loadBoards(legacy);
check(!migrated.broken && migrated.file.boards.length === 1, "migrated");
check(legacy.getItem(BOARD_KEY) === null, "legacy dropped");
check(loadBoardBody(migrated.file.active, legacy).board.texts[0].text === "hola", "legacy body");
check(loadBoards(legacy).file.active === migrated.file.active, "migrate once");

const brokenLegacy = memory();
brokenLegacy.setItem(BOARD_KEY, "{");
const kept = loadBoards(brokenLegacy);
check(kept.broken && brokenLegacy.getItem(BOARDS_KEY) === null && brokenLegacy.getItem(BOARD_KEY) === "{", "keeps broken legacy");

const store = memory();
const first = loadBoards(store);
const drawing = parseBoard(JSON.stringify({ strokes: [{ id: "s", color: "ink", size: 3, points: [{ x: 0, y: 0 }] }], texts: [], images: [{ id: "img", x: 0, y: 0, w: 10, h: 10 }] }));
saveBoardBody(first.file.active, drawing, store);
const second = { id: "b2", title: "dos" };
const file = { active: second.id, boards: [...first.file.boards, second] };
saveBoardFile(file, store);
saveBoardBody(second.id, emptyBoard(), store);
check(loadBoardBody(first.file.active, store).board.images[0].id === "img", "first kept");
check(loadBoardBody(second.id, store).board.strokes.length === 0, "second empty");
check(imageIdsElsewhere(file, second.id, store)?.has("img") === true, "image on the other board");
store.setItem(boardBodyKey(second.id), "{");
check(imageIdsElsewhere(file, first.file.active, store) === null, "unreadable sibling");
