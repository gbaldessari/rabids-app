import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Circle, CircleAlert, CircleCheck, Eraser, ImagePlus, Minus, MousePointer2, PaintBucket, Pencil, Redo2, Square, Trash2, Type, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import {
  Board,
  BoardImage,
  BoardShape,
  BoardText,
  Box,
  ERASER_RADIUS,
  ItemRef,
  PAGE_H,
  PAGE_W,
  PEN_SIZE,
  Point,
  Stroke,
  closedStroke,
  fittedSize,
  hitItem,
  hitsShape,
  hitsStroke,
  insidePolygon,
  itemBox,
  itemsInside,
  loadBoard,
  arrowEnd,
  normalizeShape,
  pagePoint,
  penPaint,
  saveBoard,
  shapeContains,
  shapeFrame,
  translate,
  withoutItems,
  zoomScroll,
} from "./board";
import { deleteBoardImage, getBoardImage, putBoardImage } from "./boardImages";
import { useI18n } from "./i18n";

const IMAGE_LIMIT = 8 * 1024 * 1024;
const PALETTE = [
  "#000000", "#7f7f7f", "#880000", "#ee0000", "#ff8800", "#ffff00", "#00aa00", "#00cc88",
  "#ffffff", "#c3c3c3", "#ffcccc", "#ffaaaa", "#aaffaa", "#00ffff", "#0000ff", "#8800ff",
  "#0088ff", "#ff00ff", "#8b4513", "#ffd700",
];
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
type Brush = "pen" | "erase" | "fill";
type ShapeTool = "rect" | "ellipse" | "arrow" | "line";
type Mode = Brush | ShapeTool | "text" | "select";

function clampZoom(value: number) {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) * 100) / 100;
}

function themeColor() {
  return document.documentElement.dataset.theme === "light" ? "#000000" : "ink";
}

function channels(color: string): [number, number, number] {
  const hex = /^#[0-9a-f]{6}$/i.test(color)
    ? color
    : color === "yellow"
      ? "#fcee0a"
      : color === "red"
        ? "#e23b3b"
        : color === "blue"
          ? "#3b82f6"
          : themeColor() === "#000000"
            ? "#000000"
            : "#f3efb0";
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function fromChannels(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}
type Notice = { text: string; error?: boolean } | null;
type Drag = { id: string; kind: "image" | "text"; x: number; y: number; ox: number; oy: number };
type Pan = { x: number; y: number; left: number; top: number };
type SelectDrag = { ox: number; oy: number; base: Board; ids: ItemRef[] };

function pointOf(event: { clientX: number; clientY: number }, page: HTMLElement): Point {
  const svg = page.querySelector("svg");
  const matrix = svg instanceof SVGSVGElement ? svg.getScreenCTM() : null;
  if (matrix) return pagePoint(event.clientX, event.clientY, matrix);
  const rect = page.getBoundingClientRect();
  return pagePoint(event.clientX, event.clientY, { a: 1, b: 0, c: 0, d: 1, e: rect.left, f: rect.top });
}

function clamp(value: number, limit: number) {
  return Math.min(limit, Math.max(0, value));
}

function hold(event: ReactPointerEvent) {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // A pointer the browser is not tracking cannot be captured. Move events still draw.
  }
}

function Ink({ stroke, marked }: { stroke: Stroke; marked?: boolean }) {
  const paint = penPaint(stroke.color);
  if (stroke.points.length < 2) {
    const point = stroke.points[0];
    return <circle cx={point.x} cy={point.y} r={stroke.size / 2} fill={paint} />;
  }
  const points = stroke.points.map((point) => `${point.x},${point.y}`).join(" ");
  return (
    <g>
      {marked && <polyline points={points} fill="none" stroke="#67f7ff" strokeWidth={stroke.size + 6} strokeLinecap="round" strokeLinejoin="round" />}
      {stroke.fill && <polygon points={points} fill={penPaint(stroke.fill)} stroke="none" />}
      <polyline points={points} fill="none" stroke={paint} strokeWidth={stroke.size} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function arrowHead(x2: number, y2: number, angle: number, size: number) {
  const left = angle + Math.PI * 0.82;
  const right = angle - Math.PI * 0.82;
  return `${x2},${y2} ${x2 + Math.cos(left) * size},${y2 + Math.sin(left) * size} ${x2 + Math.cos(right) * size},${y2 + Math.sin(right) * size}`;
}

function Figure({ shape, marked }: { shape: BoardShape; marked?: boolean }) {
  const stroke = marked ? "#67f7ff" : penPaint(shape.color);
  const fill = shape.fill ? penPaint(shape.fill) : "none";
  if (shape.kind === "line") {
    return (
      <line
        x1={shape.x}
        y1={shape.y}
        x2={shape.x + shape.w}
        y2={shape.y + shape.h}
        stroke={stroke}
        strokeWidth={PEN_SIZE}
        strokeLinecap="round"
      />
    );
  }
  if (shape.kind === "arrow") {
    const x2 = shape.x + shape.w;
    const y2 = shape.y + shape.h;
    const end = arrowEnd(shape.x, shape.y, x2, y2);
    const angle = Math.atan2(shape.h, shape.w);
    return (
      <g>
        <line x1={shape.x} y1={shape.y} x2={end.x} y2={end.y} stroke={stroke} strokeWidth={PEN_SIZE} strokeLinecap="butt" />
        <polygon points={arrowHead(x2, y2, angle, end.size)} fill={stroke} />
      </g>
    );
  }
  const framed = shapeFrame(shape);
  if (framed.w <= 0 || framed.h <= 0) return null;
  if (framed.kind === "ellipse") {
    return (
      <ellipse
        cx={framed.x + framed.w / 2}
        cy={framed.y + framed.h / 2}
        rx={framed.w / 2}
        ry={framed.h / 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={PEN_SIZE}
      />
    );
  }
  return <rect x={framed.x} y={framed.y} width={framed.w} height={framed.h} fill={fill} stroke={stroke} strokeWidth={PEN_SIZE} />;
}

export function BoardTool() {
  const { t } = useI18n();
  const [stored] = useState(loadBoard);
  const [board, setBoard] = useState(stored.board);
  const broken = stored.broken;
  const [mode, setMode] = useState<Mode>("pen");
  const [brush, setBrush] = useState<Brush>("pen");
  const [shapeTool, setShapeTool] = useState<ShapeTool>("rect");
  const [menu, setMenu] = useState<null | "brush" | "shape" | "color">(null);
  const [color, setColor] = useState(themeColor);
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [shapeDraft, setShapeDraft] = useState<BoardShape | null>(null);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<ItemRef[]>([]);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [hist, setHist] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [imageError, setImageError] = useState("");
  const view = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const boardRef = useRef(board);
  const draftRef = useRef<Stroke | null>(null);
  const shapeRef = useRef<BoardShape | null>(null);
  const drag = useRef<Drag | null>(null);
  const pan = useRef<Pan | null>(null);
  const gesture = useRef<Board | null>(null);
  const selectDrag = useRef<SelectDrag | null>(null);
  const marqueeRef = useRef<Box | null>(null);
  const cursor = useRef<Point>({ x: 80, y: 80 });
  const zoomAnchor = useRef<{ x: number; y: number; left: number; top: number; from: number; to: number } | null>(null);
  const clip = useRef<Board | null>(null);
  const past = useRef<Board[]>([]);
  const future = useRef<Board[]>([]);
  const tools = useRef<HTMLDivElement>(null);
  boardRef.current = board;
  const [focusId, setFocusId] = useState("");
  const imageKey = board.images.map((item) => item.id).join(" ");
  const notice: Notice = broken
    ? { text: t("boardBroken"), error: true }
    : failed
      ? { text: t("boardSaveFailed"), error: true }
      : imageError
        ? { text: imageError, error: true }
        : null;
  const brushMode: Brush = mode === "pen" || mode === "erase" || mode === "fill" ? mode : brush;
  const shapeMode: ShapeTool = mode === "rect" || mode === "ellipse" || mode === "arrow" || mode === "line" ? mode : shapeTool;

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      setColor((current) => (current === "ink" || current === "#000000" ? themeColor() : current));
    };
    const observer = new MutationObserver(apply);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (broken) return;
    const id = window.setTimeout(() => {
      try {
        saveBoard(board);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, 200);
    return () => window.clearTimeout(id);
  }, [board, broken]);

  useEffect(() => {
    const ids = imageKey ? imageKey.split(" ") : [];
    let dead = false;
    const created: string[] = [];
    void Promise.all(
      ids.map(async (id) => {
        const blob = await getBoardImage(id);
        if (!blob) return null;
        const url = URL.createObjectURL(blob);
        created.push(url);
        return [id, url] as const;
      }),
    ).then((pairs) => {
      if (dead) {
        created.forEach((url) => URL.revokeObjectURL(url));
        return;
      }
      setUrls(Object.fromEntries(pairs.filter((pair): pair is readonly [string, string] => pair !== null)));
    });
    return () => {
      dead = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [imageKey]);

  function zoomAt(clientX: number, clientY: number, next: number) {
    if (next === zoom) return;
    const pageEl = page.current;
    const viewEl = view.current;
    const svg = pageEl?.querySelector("svg");
    const matrix = svg instanceof SVGSVGElement ? svg.getScreenCTM() : null;
    if (viewEl && matrix) {
      const point = pagePoint(clientX, clientY, matrix);
      zoomAnchor.current = { x: point.x, y: point.y, left: viewEl.scrollLeft, top: viewEl.scrollTop, from: zoom, to: next };
    }
    setZoom(next);
  }

  useEffect(() => {
    const job = zoomAnchor.current;
    const el = view.current;
    if (!job || !el || job.to !== zoom) return;
    zoomAnchor.current = null;
    el.scrollLeft = zoomScroll(job.left, job.x, job.from, zoom);
    el.scrollTop = zoomScroll(job.top, job.y, job.from, zoom);
  }, [zoom]);

  useEffect(() => {
    const el = view.current;
    if (!el || broken) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const next = clampZoom(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
      zoomAt(event.clientX, event.clientY, next);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [broken, zoom]);

  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`slate-text-${focusId}`)?.focus();
    setFocusId("");
  }, [focusId]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (command && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (typing) return;
      if (command && event.key.toLowerCase() === "c") copySelection();
      if (command && event.key.toLowerCase() === "x") {
        event.preventDefault();
        copySelection();
        removeSelection();
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeSelection();
      }
    };
    const paste = (event: ClipboardEvent) => void pasteEvent(event);
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && tools.current?.contains(target)) return;
      setMenu(null);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
      window.removeEventListener("pointerdown", outside);
    };
  });

  function panDown(event: ReactPointerEvent) {
    if (event.button !== 2 || !view.current) return;
    pan.current = { x: event.clientX, y: event.clientY, left: view.current.scrollLeft, top: view.current.scrollTop };
    hold(event);
  }

  function panMove(event: ReactPointerEvent) {
    if (!pan.current || !view.current || event.buttons !== 2) return;
    view.current.scrollLeft = pan.current.left - (event.clientX - pan.current.x);
    view.current.scrollTop = pan.current.top - (event.clientY - pan.current.y);
  }

  function textSize(id: string) {
    const el = document.getElementById(`slate-text-${id}`);
    return { w: el?.offsetWidth || 8, h: el?.offsetHeight || 22 };
  }

  function at(event: { clientX: number; clientY: number }) {
    const point = pointOf(event, page.current!);
    cursor.current = point;
    return point;
  }

  function remember(previous: Board) {
    past.current = [...past.current, previous].slice(-50);
    future.current = [];
    setHist((value) => value + 1);
  }

  function put(next: Board) {
    boardRef.current = next;
    setBoard(next);
  }

  function record(recipe: (current: Board) => Board) {
    const current = boardRef.current;
    const next = recipe(current);
    if (next === current) return;
    remember(current);
    put(next);
  }

  function endGesture() {
    const base = gesture.current;
    gesture.current = null;
    if (!base || base === boardRef.current) return;
    remember(base);
  }

  function undo() {
    endGesture();
    const previous = past.current.pop();
    if (!previous) return;
    future.current.push(boardRef.current);
    put(previous);
    setSelected([]);
    setHist((value) => value + 1);
  }

  function redo() {
    endGesture();
    const next = future.current.pop();
    if (!next) return;
    past.current.push(boardRef.current);
    put(next);
    setSelected([]);
    setHist((value) => value + 1);
  }

  function downCapture(event: ReactPointerEvent<HTMLDivElement>) {
    if (broken || mode !== "select" || event.button !== 0) return;
    event.stopPropagation();
    const point = at(event);
    const hit = hitItem(boardRef.current, point, textSize);
    if (!hit) {
      const box = { x: point.x, y: point.y, w: 0, h: 0 };
      marqueeRef.current = box;
      setMarquee(box);
      setSelected([]);
      hold(event);
      return;
    }
    const already = selected.some((item) => item.kind === hit.kind && item.id === hit.id);
    const ids = already ? selected : [hit];
    setSelected(ids);
    gesture.current = boardRef.current;
    selectDrag.current = { ox: point.x, oy: point.y, base: boardRef.current, ids };
    hold(event);
  }

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (broken || event.button !== 0 || event.target !== event.currentTarget) return;
    const point = at(event);
    if (mode === "text") {
      const id = crypto.randomUUID();
      setFocusId(id);
      record((current) => ({
        ...current,
        texts: [...current.texts, { id, x: clamp(point.x, PAGE_W - 200), y: clamp(point.y, PAGE_H - 40), text: "" }],
      }));
      return;
    }
    if (mode === "fill") {
      fill(point);
      return;
    }
    if (mode === "rect" || mode === "ellipse" || mode === "arrow" || mode === "line") {
      hold(event);
      const figure: BoardShape = { id: crypto.randomUUID(), kind: mode, x: point.x, y: point.y, w: 0, h: 0, color, fill: null };
      shapeRef.current = figure;
      setShapeDraft(figure);
      return;
    }
    hold(event);
    if (mode === "erase") {
      erase(point);
      return;
    }
    if (mode === "select") return;
    const stroke: Stroke = { id: crypto.randomUUID(), color, size: PEN_SIZE, points: [point] };
    draftRef.current = stroke;
    setDraft(stroke);
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const point = at(event);
    const moving = selectDrag.current;
    if (moving) {
      const dx = point.x - moving.ox;
      const dy = point.y - moving.oy;
      if (Math.hypot(dx, dy) >= 1) put(translate(moving.base, moving.ids, dx, dy));
      return;
    }
    const box = marqueeRef.current;
    if (box) {
      const next = { ...box, w: point.x - box.x, h: point.y - box.y };
      marqueeRef.current = next;
      setMarquee(next);
      return;
    }
    if (event.target !== event.currentTarget) return;
    if (mode === "erase" && event.buttons === 1) {
      erase(point);
      return;
    }
    const figure = shapeRef.current;
    if (figure) {
      const next = { ...figure, w: point.x - figure.x, h: point.y - figure.y };
      shapeRef.current = next;
      setShapeDraft(next);
      return;
    }
    const stroke = draftRef.current;
    if (!stroke) return;
    const last = stroke.points[stroke.points.length - 1];
    if (stroke.points.length >= 4000 || Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;
    stroke.points.push(point);
    setDraft({ ...stroke, points: stroke.points.slice() });
  }

  function up() {
    if (selectDrag.current) {
      const drag = selectDrag.current;
      selectDrag.current = null;
      if (Math.hypot(cursor.current.x - drag.ox, cursor.current.y - drag.oy) < 1) gesture.current = null;
      endGesture();
      return;
    }
    if (marqueeRef.current) {
      const box = marqueeRef.current;
      marqueeRef.current = null;
      setMarquee(null);
      if (Math.hypot(box.w, box.h) >= 4) setSelected(itemsInside(boardRef.current, box));
      return;
    }
    const figure = shapeRef.current;
    shapeRef.current = null;
    if (figure) {
      setShapeDraft(null);
      const ready = normalizeShape(figure);
      if (ready) record((current) => ({ ...current, shapes: [...current.shapes, ready] }));
      return;
    }
    const stroke = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (stroke) record((current) => ({ ...current, strokes: [...current.strokes, stroke] }));
    endGesture();
  }

  function erase(point: Point) {
    if (!gesture.current) gesture.current = boardRef.current;
    const current = boardRef.current;
    put({
      ...current,
      strokes: current.strokes.filter((stroke) => !hitsStroke(stroke, point, ERASER_RADIUS)),
      shapes: current.shapes.filter((shape) => !hitsShape(shape, point, ERASER_RADIUS)),
    });
  }

  function fill(point: Point) {
    record((current) => {
      const shape = [...current.shapes].reverse().find((item) => (item.kind === "rect" || item.kind === "ellipse") && shapeContains(item, point));
      if (shape) {
        const next = shape.fill === color ? null : color;
        return { ...current, shapes: current.shapes.map((item) => (item.id === shape.id ? { ...item, fill: next } : item)) };
      }
      const stroke = [...current.strokes].reverse().find((item) => closedStroke(item.points) && insidePolygon(item.points, point));
      if (!stroke) return current;
      const next = stroke.fill === color ? null : color;
      return { ...current, strokes: current.strokes.map((item) => (item.id === stroke.id ? { ...item, fill: next } : item)) };
    });
  }

  function beginDrag(event: ReactPointerEvent, kind: Drag["kind"], item: { id: string; x: number; y: number }) {
    if (event.button !== 0) return;
    event.stopPropagation();
    hold(event);
    if (!gesture.current) gesture.current = boardRef.current;
    const origin = at(event);
    drag.current = { id: item.id, kind, x: item.x, y: item.y, ox: origin.x, oy: origin.y };
  }

  function dragMove(event: ReactPointerEvent) {
    const current = drag.current;
    if (!current) return;
    const now = at(event);
    const x = clamp(current.x + now.x - current.ox, PAGE_W - 24);
    const y = clamp(current.y + now.y - current.oy, PAGE_H - 24);
    const value = boardRef.current;
    put(
      current.kind === "image"
        ? { ...value, images: value.images.map((item) => (item.id === current.id ? { ...item, x, y } : item)) }
        : { ...value, texts: value.texts.map((item) => (item.id === current.id ? { ...item, x, y } : item)) },
    );
  }

  function dragEnd() {
    drag.current = null;
    endGesture();
  }

  function changeText(id: string, text: string) {
    if (!gesture.current) gesture.current = boardRef.current;
    const current = boardRef.current;
    put({ ...current, texts: current.texts.map((item) => (item.id === id ? { ...item, text } : item)) });
  }

  function removeText(id: string) {
    record((current) => ({ ...current, texts: current.texts.filter((item) => item.id !== id) }));
  }

  function forgetImages(ids: string[]) {
    const alive = new Set([...past.current, boardRef.current, ...future.current].flatMap((item) => item.images.map((image) => image.id)));
    for (const id of ids) if (!alive.has(id)) void deleteBoardImage(id).catch(() => {});
  }

  function removeImage(id: string) {
    record((current) => ({ ...current, images: current.images.filter((item) => item.id !== id) }));
    forgetImages([id]);
  }

  function removeSelection() {
    const items = selected;
    if (items.length === 0) return;
    const images = items.filter((item) => item.kind === "image").map((item) => item.id);
    record((current) => withoutItems(current, items));
    setSelected([]);
    forgetImages(images);
  }

  async function addImage(file: File, where?: Point) {
    if (!file.type.startsWith("image/")) {
      setImageError(t("wrongFile"));
      return;
    }
    if (file.size > IMAGE_LIMIT) {
      setImageError(t("imageTooBig"));
      return;
    }
    const id = crypto.randomUUID();
    try {
      const measured = await measure(file);
      const size = fittedSize(measured.width, measured.height);
      await putBoardImage(id, file);
      const spot = where ?? cursor.current;
      record((current) => ({
        ...current,
        images: [...current.images, { id, x: clamp(spot.x, PAGE_W - size.w), y: clamp(spot.y, PAGE_H - size.h), ...size }],
      }));
      setImageError("");
    } catch {
      setImageError(t("imageFailed"));
    }
  }

  function addTextAt(text: string, where: Point) {
    const id = crypto.randomUUID();
    setFocusId(id);
    record((current) => ({
      ...current,
      texts: [...current.texts, { id, x: clamp(where.x, PAGE_W - 200), y: clamp(where.y, PAGE_H - 40), text }],
    }));
  }

  function copySelection() {
    const items = selected;
    if (items.length === 0) return;
    const current = boardRef.current;
    const has = (kind: ItemRef["kind"], id: string) => items.some((item) => item.kind === kind && item.id === id);
    clip.current = JSON.parse(
      JSON.stringify({
        strokes: current.strokes.filter((item) => has("stroke", item.id)),
        texts: current.texts.filter((item) => has("text", item.id)),
        images: current.images.filter((item) => has("image", item.id)),
        shapes: current.shapes.filter((item) => has("shape", item.id)),
      }),
    ) as Board;
  }

  async function pasteClip(where: Point) {
    const source = clip.current;
    if (!source) return;
    const boxes = [
      ...source.strokes.flatMap((item) => item.points),
      ...source.texts.map((item) => ({ x: item.x, y: item.y })),
      ...source.images.map((item) => ({ x: item.x, y: item.y })),
      ...source.shapes.map((item) => ({ x: item.x, y: item.y })),
    ];
    if (boxes.length === 0) return;
    const minX = Math.min(...boxes.map((item) => item.x));
    const minY = Math.min(...boxes.map((item) => item.y));
    const dx = where.x - minX;
    const dy = where.y - minY;
    const images: BoardImage[] = [];
    for (const image of source.images) {
      const blob = await getBoardImage(image.id);
      if (!blob) continue;
      const id = crypto.randomUUID();
      await putBoardImage(id, blob);
      images.push({ ...image, id, x: image.x + dx, y: image.y + dy });
    }
    const round = (value: number) => Math.round(value * 10) / 10;
    record((current) => ({
      strokes: [
        ...current.strokes,
        ...source.strokes.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          points: item.points.map((point) => ({ x: round(point.x + dx), y: round(point.y + dy) })),
        })),
      ],
      texts: [...current.texts, ...source.texts.map((item) => ({ ...item, id: crypto.randomUUID(), x: round(item.x + dx), y: round(item.y + dy) }))],
      images: [...current.images, ...images],
      shapes: [...current.shapes, ...source.shapes.map((item) => ({ ...item, id: crypto.randomUUID(), x: round(item.x + dx), y: round(item.y + dy) }))],
    }));
  }

  async function pasteEvent(event: ClipboardEvent) {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
    const image = [...(event.clipboardData?.items ?? [])].find((item) => item.type.startsWith("image/"))?.getAsFile();
    if (image) {
      event.preventDefault();
      await addImage(image, cursor.current);
      return;
    }
    const text = event.clipboardData?.getData("text/plain");
    if (text) {
      event.preventDefault();
      addTextAt(text, cursor.current);
      return;
    }
    if (clip.current) {
      event.preventDefault();
      await pasteClip(cursor.current);
    }
  }

  return (
    <section className="slate" aria-label={t("boardTool")}>
      <div className="row slate-tools" role="toolbar" aria-label={t("boardTool")} ref={tools}>
        <span className="tool-split">
          <button type="button" aria-pressed={mode === brushMode} disabled={broken} onClick={() => setMode(brushMode)}>
            {brushMode === "erase" ? <Eraser /> : brushMode === "fill" ? <PaintBucket /> : <Pencil />}
            {brushMode === "erase" ? t("eraser") : brushMode === "fill" ? t("fill") : t("pen")}
          </button>
          <button type="button" className="tool-caret" aria-label={t("brushes")} aria-expanded={menu === "brush"} disabled={broken} onClick={() => setMenu(menu === "brush" ? null : "brush")}>
            <ChevronDown />
          </button>
          {menu === "brush" && (
            <div className="slate-menu" role="menu">
              <button type="button" aria-pressed={brushMode === "pen"} onClick={() => { setBrush("pen"); setMode("pen"); setMenu(null); }}>
                <Pencil />
                {t("pen")}
              </button>
              <button type="button" aria-pressed={brushMode === "erase"} onClick={() => { setBrush("erase"); setMode("erase"); setMenu(null); }}>
                <Eraser />
                {t("eraser")}
              </button>
              <button type="button" aria-pressed={brushMode === "fill"} onClick={() => { setBrush("fill"); setMode("fill"); setMenu(null); }}>
                <PaintBucket />
                {t("fill")}
              </button>
            </div>
          )}
        </span>
        <span className="tool-split">
          <button type="button" aria-pressed={mode === shapeMode} disabled={broken} onClick={() => setMode(shapeMode)}>
            {shapeMode === "ellipse" ? <Circle /> : shapeMode === "arrow" ? <ArrowUpRight /> : shapeMode === "line" ? <Minus /> : <Square />}
            {shapeMode === "ellipse" ? t("shapeEllipse") : shapeMode === "arrow" ? t("shapeArrow") : shapeMode === "line" ? t("shapeLine") : t("shapeRect")}
          </button>
          <button type="button" className="tool-caret" aria-label={t("shapes")} aria-expanded={menu === "shape"} disabled={broken} onClick={() => setMenu(menu === "shape" ? null : "shape")}>
            <ChevronDown />
          </button>
          {menu === "shape" && (
            <div className="slate-menu" role="menu">
              <button type="button" onClick={() => { setShapeTool("rect"); setMode("rect"); setMenu(null); }}>
                <Square />
                {t("shapeRect")}
              </button>
              <button type="button" onClick={() => { setShapeTool("ellipse"); setMode("ellipse"); setMenu(null); }}>
                <Circle />
                {t("shapeEllipse")}
              </button>
              <button type="button" onClick={() => { setShapeTool("arrow"); setMode("arrow"); setMenu(null); }}>
                <ArrowUpRight />
                {t("shapeArrow")}
              </button>
              <button type="button" onClick={() => { setShapeTool("line"); setMode("line"); setMenu(null); }}>
                <Minus />
                {t("shapeLine")}
              </button>
            </div>
          )}
        </span>
        <span className="tool-split">
          <button type="button" className="swatch chosen" style={{ background: penPaint(color) }} aria-label={t("color")} aria-expanded={menu === "color"} disabled={broken} onClick={() => setMenu(menu === "color" ? null : "color")} />
          {menu === "color" && (
            <div className="slate-menu colors" role="menu">
              <button type="button" className="swatch" style={{ background: penPaint("ink") }} aria-label={t("penInk")} title={t("penInk")} aria-pressed={color === "ink"} onClick={() => { setColor("ink"); setMenu(null); }} />
              {PALETTE.map((value) => (
                <button key={value} type="button" className="swatch" style={{ background: value }} aria-label={value} title={value} aria-pressed={color === value} onClick={() => { setColor(value); setMenu(null); }} />
              ))}
              <div className="rgb">
                {(["R", "G", "B"] as const).map((channel, index) => (
                  <label key={channel}>
                    <span>{channel}</span>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      aria-label={channel}
                      value={channels(color)[index]}
                      onChange={(event) => {
                        const next = channels(color);
                        next[index] = Number(event.target.value);
                        setColor(fromChannels(next[0], next[1], next[2]));
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </span>
        <button type="button" aria-pressed={mode === "select"} disabled={broken} onClick={() => setMode("select")}>
          <MousePointer2 />
          {t("select")}
        </button>
        <button type="button" aria-pressed={mode === "text"} disabled={broken} onClick={() => setMode("text")}>
          <Type />
          {t("noteBody")}
        </button>
        <button type="button" disabled={broken} onClick={() => picker.current?.click()}>
          <ImagePlus />
          {t("addImage")}
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void addImage(file);
          }}
        />
        <button type="button" aria-label={t("undo")} title={t("undo")} disabled={broken || hist < 0 || past.current.length === 0} onClick={undo}>
          <Undo2 />
        </button>
        <button type="button" aria-label={t("redo")} title={t("redo")} disabled={broken || future.current.length === 0} onClick={redo}>
          <Redo2 />
        </button>
        <span className="slate-zoom">
          <button
            type="button"
            disabled={broken || zoom <= MIN_ZOOM}
            aria-label={t("zoomOut")}
            title={t("zoomOut")}
            onClick={() => {
              const el = view.current;
              const rect = el?.getBoundingClientRect();
              zoomAt((rect?.left ?? 0) + (el?.clientWidth ?? 0) / 2, (rect?.top ?? 0) + (el?.clientHeight ?? 0) / 2, clampZoom(zoom / 1.25));
            }}
          >
            <ZoomOut />
          </button>
          <button
            type="button"
            disabled={broken}
            aria-label={t("zoomReset")}
            title={t("zoomReset")}
            onClick={() => {
              const el = view.current;
              const rect = el?.getBoundingClientRect();
              zoomAt((rect?.left ?? 0) + (el?.clientWidth ?? 0) / 2, (rect?.top ?? 0) + (el?.clientHeight ?? 0) / 2, 1);
            }}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            disabled={broken || zoom >= MAX_ZOOM}
            aria-label={t("zoomIn")}
            title={t("zoomIn")}
            onClick={() => {
              const el = view.current;
              const rect = el?.getBoundingClientRect();
              zoomAt((rect?.left ?? 0) + (el?.clientWidth ?? 0) / 2, (rect?.top ?? 0) + (el?.clientHeight ?? 0) / 2, clampZoom(zoom * 1.25));
            }}
          >
            <ZoomIn />
          </button>
        </span>
      </div>
      {notice && (
        <p className={notice.error ? "notice error" : "notice success"} role={notice.error ? "alert" : "status"}>
          {notice.error ? <CircleAlert /> : <CircleCheck />}
          {notice.text}
        </p>
      )}
      <div
        className="slate-view"
        ref={view}
        onPointerDown={panDown}
        onPointerMove={panMove}
        onPointerUp={() => {
          pan.current = null;
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="slate-fit" style={{ width: PAGE_W * zoom, height: PAGE_H * zoom }}>
        <div
          className="slate-page"
          ref={page}
          data-tool={mode}
          style={{ transform: `scale(${zoom})` }}
          onPointerDownCapture={downCapture}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <svg className="slate-ink" width={PAGE_W} height={PAGE_H} aria-hidden="true">
            {board.strokes.map((stroke) => (
              <Ink key={stroke.id} stroke={stroke} marked={selected.some((item) => item.kind === "stroke" && item.id === stroke.id)} />
            ))}
            {draft && <Ink stroke={draft} />}
            {board.shapes.map((shape) => (
              <Figure key={shape.id} shape={shape} marked={selected.some((item) => item.kind === "shape" && item.id === shape.id)} />
            ))}
            {shapeDraft && <Figure shape={shapeDraft} />}
          </svg>
          {board.texts.map((item) => (
            <TextBox
              key={item.id}
              item={item}
              writing={t("noteBody")}
              onChange={(text) => changeText(item.id, text)}
              onRemove={() => removeText(item.id)}
              onFinish={endGesture}
            />
          ))}
          {board.images.map((item) => (
            <Picture
              key={item.id}
              item={item}
              url={urls[item.id] ?? ""}
              label={t("deleteNote")}
              onRemove={() => removeImage(item.id)}
              onDragDown={(event) => beginDrag(event, "image", item)}
              onDragMove={dragMove}
              onDragEnd={dragEnd}
            />
          ))}
          {selected.map((item) => {
            if (item.kind === "stroke" || item.kind === "shape") return null;
            const box = itemBox(board, item, textSize);
            if (!box) return null;
            return <div key={`${item.kind}-${item.id}`} className="slate-select" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />;
          })}
          {marquee && (
            <div
              className="slate-select"
              style={{
                left: Math.min(marquee.x, marquee.x + marquee.w),
                top: Math.min(marquee.y, marquee.y + marquee.h),
                width: Math.abs(marquee.w),
                height: Math.abs(marquee.h),
              }}
            />
          )}
        </div>
        </div>
      </div>
    </section>
  );
}

function measure(file: File) {
  const url = URL.createObjectURL(file);
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("board"));
    };
    image.src = url;
  });
}

function TextBox({
  item,
  writing,
  onChange,
  onRemove,
  onFinish,
}: {
  item: BoardText;
  writing: string;
  onChange: (text: string) => void;
  onRemove: () => void;
  onFinish: () => void;
}) {
  return (
    <textarea
      id={`slate-text-${item.id}`}
      className="slate-text"
      style={{ left: item.x, top: item.y }}
      aria-label={writing}
      value={item.text}
      rows={1}
      onPointerDown={(event) => event.stopPropagation()}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => {
        onFinish();
        if (!item.text.trim()) onRemove();
      }}
    />
  );
}

function Picture({
  item,
  url,
  label,
  onRemove,
  onDragDown,
  onDragMove,
  onDragEnd,
}: {
  item: BoardImage;
  url: string;
  label: string;
  onRemove: () => void;
  onDragDown: (event: ReactPointerEvent) => void;
  onDragMove: (event: ReactPointerEvent) => void;
  onDragEnd: () => void;
}) {
  return (
    <div
      className="slate-image"
      style={{ left: item.x, top: item.y, width: item.w, height: item.h }}
      onPointerDown={onDragDown}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
    >
      {url ? <img src={url} alt="" draggable={false} /> : <div className="slate-missing" />}
      <button type="button" className="icon-btn" aria-label={label} title={label} onPointerDown={(event) => event.stopPropagation()} onClick={onRemove}>
        <Trash2 />
      </button>
    </div>
  );
}
