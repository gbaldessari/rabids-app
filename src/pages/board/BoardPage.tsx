import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ArrowUpRight, ChevronDown, Circle, CircleAlert, CircleCheck, Eraser, GripVertical, ImagePlus, Minus, MousePointer2, PaintBucket, PanelLeftClose, PanelLeftOpen, Pencil, Pin, Plus, Redo2, Square, Trash2, Type, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import {
  Board,
  BoardFile,
  BoardImage,
  BoardShape,
  Box,
  ERASER_RADIUS,
  ItemRef,
  PAGE_H,
  PAGE_W,
  PEN_SIZE,
  Point,
  Stroke,
  emptyBoard,
  fillRegions,
  fillsWith,
  hitsFill,
  loopsPath,
  paintAt,
  fittedSize,
  imageScale,
  hitItem,
  hitsShape,
  hitsStroke,
  imageIdsElsewhere,
  itemBox,
  itemsInside,
  loadBoardBody,
  loadBoards,
  normalizeShape,
  pagePoint,
  penPaint,
  removeBoardBody,
  saveBoardBody,
  saveBoardFile,
  translate,
  withoutItems,
  zoomScroll,
} from "../../services/board/board";
import { deleteBoardImage, getBoardImage, putBoardImage } from "../../services/board/boardImages";
import { disk } from "../../services/store/store";
import { inApp } from "../../commons/command";
import { moveWithin, setPinned } from "../../commons/order";
import { useReorder } from "../../commons/useReorder";
import { dropHits, firstAccepted } from "../../commons/dropHit";
import { useI18n } from "../../commons/i18n";import { Figure } from "./subcomponents/Figure";
import { Ink } from "./subcomponents/Ink";
import { Picture } from "./subcomponents/Picture";
import { TextBox } from "./subcomponents/TextBox";
import "./board.css";

const IMAGE_LIMIT = 8 * 1024 * 1024;
const BOARD_CLIP = "application/x-rabids-board";
const BOARD_SIDE_KEY = "rabids-board-side";
const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico"] as const;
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
type Resize = { id: string; x: number; y: number; w: number; h: number; ox: number; oy: number };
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

export function BoardPage() {
  const { t } = useI18n();
  const [stored] = useState(() => {
    const loaded = loadBoards();
    const body = loaded.broken ? { board: emptyBoard(), broken: true } : loadBoardBody(loaded.file.active);
    return { ...loaded, body };
  });
  const [file, setFile] = useState(stored.file);
  const [board, setBoard] = useState(stored.body.board);
  const catalogBroken = stored.broken;
  const [bodyBroken, setBodyBroken] = useState(stored.body.broken);
  const broken = catalogBroken || bodyBroken;
  const [mode, setMode] = useState<Mode>("pen");
  const [brush, setBrush] = useState<Brush>("pen");
  const [shapeTool, setShapeTool] = useState<ShapeTool>("rect");
  const [menu, setMenu] = useState<null | "brush" | "shape" | "color">(null);
  const [color, setColor] = useState(themeColor);
  const [custom, setCustom] = useState<string | null>(null);
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [shapeDraft, setShapeDraft] = useState<BoardShape | null>(null);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<ItemRef[]>([]);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [hist, setHist] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [imageError, setImageError] = useState("");
  const [sideMin, setSideMin] = useState(() => disk.getItem(BOARD_SIDE_KEY) === "min");
  const view = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const boardRef = useRef(board);
  const draftRef = useRef<Stroke | null>(null);
  const shapeRef = useRef<BoardShape | null>(null);
  const drag = useRef<Drag | null>(null);
  const resize = useRef<Resize | null>(null);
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
  const zone = useRef<HTMLElement>(null);
  const addImageRef = useRef<(file: File, where?: Point) => Promise<void>>(async () => {});
  const fileRef = useRef(file);
  const bodyBrokenRef = useRef(bodyBroken);
  const titleRef = useRef<HTMLInputElement>(null);
  const focusTitle = useRef(false);
  const reorder = useReorder(file.boards, (boards) => writeFile({ ...fileRef.current, boards }));
  boardRef.current = board;
  fileRef.current = file;
  bodyBrokenRef.current = bodyBroken;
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
    if (!focusTitle.current) return;
    focusTitle.current = false;
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView({ block: "nearest" });
  }, [file.active]);

  useEffect(() => {
    if (catalogBroken || bodyBroken) return;
    const id = file.active;
    const timer = window.setTimeout(() => {
      try {
        saveBoardBody(id, board);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [board, file.active, catalogBroken, bodyBroken]);

  useEffect(() => {
    return () => {
      if (catalogBroken || bodyBrokenRef.current) return;
      try {
        saveBoardBody(fileRef.current.active, boardRef.current);
      } catch {
        // Leaving the tool cannot show the error. The next edit tries again.
      }
    };
  }, [catalogBroken]);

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

  useEffect(() => {
    if (!inApp() || broken) return;
    let webview;
    try {
      webview = getCurrentWebview();
    } catch {
      return;
    }
    let unlisten = () => {};
    let dead = false;
    webview
      .onDragDropEvent((event) => {
        const el = zone.current;
        if (!el || dead) return;
        const payload = event.payload;
        if (payload.type !== "drop") return;
        const root = document.getElementById("root");
        const zoom = Number.parseFloat(root ? getComputedStyle(root).getPropertyValue("zoom") : "");
        const factor = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
        if (!dropHits(el.getBoundingClientRect(), payload.position, window.devicePixelRatio, factor)) return;
        const path = firstAccepted(payload.paths, IMAGE_EXT);
        if (!path) {
          setImageError(t("wrongFile"));
          return;
        }
        void fileAt(path)
          .then((file) => addImageRef.current(file))
          .catch((err: unknown) => setImageError(String(err)));
      })
      .then(
        (fn) => {
          if (dead) fn();
          else unlisten = fn;
        },
        () => {},
      );
    return () => {
      dead = true;
      unlisten();
    };
  }, [broken, t]);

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
      if (event.target instanceof HTMLInputElement) return;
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
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeSelection();
      }
    };
    const copy = (event: ClipboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || selected.length === 0) return;
      event.preventDefault();
      copySelection();
      event.clipboardData?.setData("text/plain", clip.current?.texts.map((item) => item.text).join("\n") ?? "");
      event.clipboardData?.setData(BOARD_CLIP, "1");
      if (event.type === "cut") removeSelection();
    };
    const paste = (event: ClipboardEvent) => void pasteEvent(event);
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && tools.current?.contains(target)) return;
      setMenu(null);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("copy", copy);
    window.addEventListener("cut", copy);
    window.addEventListener("paste", paste);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("copy", copy);
      window.removeEventListener("cut", copy);
      window.removeEventListener("paste", paste);
      window.removeEventListener("pointerdown", outside);
    };
  });

  function panDown(event: ReactPointerEvent) {
    if (event.button !== 2 || !view.current) return;
    pan.current = { x: event.clientX, y: event.clientY, left: view.current.scrollLeft, top: view.current.scrollTop };
    view.current.dataset.panning = "";
    hold(event);
  }

  function panEnd() {
    pan.current = null;
    delete view.current?.dataset.panning;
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
    if (event.target instanceof Element && event.target.closest(".slate-image button, .slate-resize, .slate-grip")) return;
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
      fills: (current.fills ?? []).filter((item) => !hitsFill(item, point, ERASER_RADIUS)),
    });
  }

  function fill(point: Point) {
    record((current) => paintAt(current, point, color, crypto.randomUUID()));
  }

  function beginDrag(event: ReactPointerEvent, kind: Drag["kind"], item: { id: string; x: number; y: number }) {
    if (event.button !== 0) return;
    event.stopPropagation();
    hold(event);
    endGesture();
    gesture.current = boardRef.current;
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

  function beginResize(event: ReactPointerEvent, item: BoardImage) {
    if (event.button !== 0) return;
    event.stopPropagation();
    hold(event);
    if (!gesture.current) gesture.current = boardRef.current;
    const origin = at(event);
    resize.current = { id: item.id, x: item.x, y: item.y, w: item.w, h: item.h, ox: origin.x, oy: origin.y };
  }

  function resizeMove(event: ReactPointerEvent) {
    const current = resize.current;
    if (!current) return;
    const now = at(event);
    const span = Math.hypot(current.w + now.x - current.ox, current.h + now.y - current.oy);
    const orig = Math.hypot(current.w, current.h);
    const size = imageScale(current.w, current.h, orig > 0 ? span / orig : 1);
    const value = boardRef.current;
    put({ ...value, images: value.images.map((item) => (item.id === current.id ? { ...item, ...size } : item)) });
  }

  function resizeEnd() {
    resize.current = null;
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
    const elsewhere = imageIdsElsewhere(fileRef.current, fileRef.current.active);
    for (const id of ids) {
      if (alive.has(id) || elsewhere === null || elsewhere.has(id)) continue;
      void deleteBoardImage(id).catch(() => {});
    }
  }

  function commitDrafts() {
    const figure = shapeRef.current;
    shapeRef.current = null;
    setShapeDraft(null);
    if (figure) {
      const ready = normalizeShape(figure);
      if (ready) record((current) => ({ ...current, shapes: [...current.shapes, ready] }));
    }
    const stroke = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (stroke) record((current) => ({ ...current, strokes: [...current.strokes, stroke] }));
    selectDrag.current = null;
    marqueeRef.current = null;
    setMarquee(null);
    drag.current = null;
    endGesture();
    setSelected([]);
  }

  function dropUndoImages() {
    const kept = new Set(boardRef.current.images.map((image) => image.id));
    const seen = [...past.current, ...future.current].flatMap((item) => item.images.map((image) => image.id));
    past.current = [];
    future.current = [];
    setHist((value) => value + 1);
    forgetImages(seen.filter((id) => !kept.has(id)));
  }

  function showBoard(next: BoardFile, brokenBody: boolean) {
    fileRef.current = next;
    setFile(next);
    setBodyBroken(brokenBody);
    const loaded = brokenBody ? emptyBoard() : loadBoardBody(next.active).board;
    if (!brokenBody) put(loaded);
    else {
      boardRef.current = emptyBoard();
      setBoard(emptyBoard());
    }
    if (view.current) {
      view.current.scrollLeft = 0;
      view.current.scrollTop = 0;
    }
    setZoom(1);
  }

  function persist(next: BoardFile) {
    saveBoardFile(next);
    if (!bodyBroken) saveBoardBody(file.active, boardRef.current);
  }

  function openBoard(id: string) {
    if (catalogBroken || id === file.active) return;
    setMenu(null);
    if (!bodyBroken) {
      commitDrafts();
      try {
        persist({ ...file, active: file.active });
        setFailed(false);
      } catch {
        setFailed(true);
        return;
      }
      dropUndoImages();
    } else {
      past.current = [];
      future.current = [];
    }
    let next: BoardFile;
    try {
      next = { ...fileRef.current, active: id };
      saveBoardFile(next);
      setFailed(false);
    } catch {
      setFailed(true);
      return;
    }
    const loaded = loadBoardBody(id);
    showBoard(next, loaded.broken);
    if (!loaded.broken) put(loaded.board);
  }

  function addBoard() {
    if (catalogBroken) return;
    setMenu(null);
    if (!bodyBroken) {
      commitDrafts();
      try {
        saveBoardBody(file.active, boardRef.current);
        setFailed(false);
      } catch {
        setFailed(true);
        return;
      }
      dropUndoImages();
    }
    const id = crypto.randomUUID();
    const next: BoardFile = { active: id, boards: [...fileRef.current.boards, { id, title: "" }] };
    try {
      saveBoardBody(id, emptyBoard());
      saveBoardFile(next);
      setFailed(false);
    } catch {
      setFailed(true);
      return;
    }
    if (sideMin) {
      disk.setItem(BOARD_SIDE_KEY, "open");
      setSideMin(false);
    }
    focusTitle.current = true;
    showBoard(next, false);
    put(emptyBoard());
  }

  function renameBoard(title: string) {
    if (catalogBroken) return;
    const next: BoardFile = {
      ...file,
      boards: file.boards.map((item) => (item.id === file.active ? { ...item, title } : item)),
    };
    try {
      saveBoardFile(next);
      setFailed(false);
    } catch {
      setFailed(true);
      return;
    }
    fileRef.current = next;
    setFile(next);
  }

  function deleteBoard() {
    if (catalogBroken || bodyBroken || file.boards.length < 2) return;
    setMenu(null);
    const index = file.boards.findIndex((item) => item.id === file.active);
    const removed = file.active;
    const rest = file.boards.filter((item) => item.id !== removed);
    const next: BoardFile = { active: rest[Math.max(0, index - 1)].id, boards: rest };
    const doomed = new Set(
      [...past.current, boardRef.current, ...future.current].flatMap((item) => item.images.map((image) => image.id)),
    );
    try {
      saveBoardFile(next);
      if (!bodyBroken) removeBoardBody(removed);
      setFailed(false);
    } catch {
      setFailed(true);
      return;
    }
    past.current = [];
    future.current = [];
    setHist((value) => value + 1);
    const loaded = loadBoardBody(next.active);
    showBoard(next, loaded.broken);
    if (!loaded.broken) put(loaded.board);
    if (!bodyBroken) {
      const elsewhere = imageIdsElsewhere(next, "");
      if (elsewhere) {
        for (const id of doomed) if (!elsewhere.has(id)) void deleteBoardImage(id).catch(() => {});
      }
    }
  }

  function writeFile(next: BoardFile) {
    try {
      saveBoardFile(next);
      setFailed(false);
    } catch {
      setFailed(true);
      return;
    }
    fileRef.current = next;
    setFile(next);
  }

  function pinBoard(id: string) {
    if (catalogBroken) return;
    const item = file.boards.find((entry) => entry.id === id);
    if (!item) return;
    const boards = setPinned(file.boards, id, !item.pinned);
    if (boards === file.boards) return;
    writeFile({ ...file, boards });
  }

  function nudgeBoard(id: string, delta: number) {
    const index = file.boards.findIndex((item) => item.id === id);
    const target = file.boards[index + delta];
    if (!target) return;
    const boards = moveWithin(file.boards, id, target.id);
    if (boards !== file.boards) writeFile({ ...file, boards });
  }

  function toggleSide() {
    const next = !sideMin;
    disk.setItem(BOARD_SIDE_KEY, next ? "min" : "open");
    setSideMin(next);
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
    if (!isImageFile(file)) {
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

  addImageRef.current = addImage;

  async function chooseImage() {
    if (!inApp()) {
      picker.current?.click();
      return;
    }
    try {
      const path = await invoke<string | null>("pick_board_image");
      if (!path) return;
      await addImage(await fileAt(path));
    } catch (err) {
      setImageError(String(err));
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
    const fills = fillsWith(current, items);
    clip.current = JSON.parse(
      JSON.stringify({
        strokes: current.strokes.filter((item) => has("stroke", item.id)),
        texts: current.texts.filter((item) => has("text", item.id)),
        images: current.images.filter((item) => has("image", item.id)),
        shapes: current.shapes.filter((item) => has("shape", item.id)),
        fills: (current.fills ?? []).filter((item) => fills.has(item.id)),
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
      fills: [
        ...(current.fills ?? []),
        ...source.fills.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          loops: item.loops.map((loop) => loop.map((point) => ({ x: round(point.x + dx), y: round(point.y + dy) }))),
        })),
      ],
    }));
  }

  async function pasteEvent(event: ClipboardEvent) {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
    if (clip.current && event.clipboardData?.types.includes(BOARD_CLIP)) {
      event.preventDefault();
      await pasteClip(cursor.current);
      return;
    }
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

  const regions = fillRegions(board);
  const firstFree = file.boards.findIndex((item) => !item.pinned);

  return (
    <section
      className="slate"
      aria-label={t("boardTool")}
      ref={zone}
      onDragOver={(event) => {
        if ([...event.dataTransfer.types].includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (inApp()) return;
        const dropped = [...event.dataTransfer.files].find(isImageFile);
        if (!dropped) return;
        event.preventDefault();
        void addImage(dropped);
      }}
    >
      <div className="slate-work">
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
                <button
                  type="button"
                  className={custom ? "swatch" : "swatch empty"}
                  style={custom ? { background: custom } : undefined}
                  aria-label={t("customColor")}
                  data-tip={t("customColor")}
                  aria-pressed={custom != null && color === custom}
                  disabled={custom == null}
                  onClick={() => {
                    if (!custom) return;
                    setColor(custom);
                    setMenu(null);
                  }}
                />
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
                        const mixed = fromChannels(next[0], next[1], next[2]);
                        setCustom(mixed);
                        setColor(mixed);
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
        <button type="button" disabled={broken} onClick={() => void chooseImage()}>
          <ImagePlus />
          {t("addImage")}
        </button>
        <input
          ref={picker}
          className="slate-file"
          type="file"
          accept="image/*"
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
      <div className="slate-body">
      {!catalogBroken && (
        <aside className="board-side" data-min={sideMin} aria-label={t("boards")}>
          <div className="board-side-head">
            <p className="section-label">{t("boards")}</p>
            <button
              type="button"
              className="icon-btn side-toggle"
              aria-pressed={sideMin}
              aria-label={sideMin ? t("expandSidebar") : t("collapseSidebar")}
              data-tip={sideMin ? t("expandSidebar") : t("collapseSidebar")}
              onClick={toggleSide}
            >
              {sideMin ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
          </div>
          <button type="button" className="primary" aria-label={t("newBoard")} data-tip={sideMin ? t("newBoard") : undefined} onClick={addBoard}>
            <Plus />
            <span>{t("newBoard")}</span>
          </button>
          <div className="board-side-list" role="list" data-order-scope="" aria-hidden={sideMin || undefined}>
                {file.boards.map((item, index) => (
                  <div
                    key={item.id}
                    role="listitem"
                    className="board-row"
                    data-order-id={item.id}
                    data-current={item.id === file.active || undefined}
                    data-pinned={item.pinned || undefined}
                    data-over={reorder.over === item.id || undefined}
                    data-split={index === firstFree && firstFree > 0 || undefined}
                  >
                    <button
                      type="button"
                      className="icon-btn grip"
                      aria-label={t("reorder")}
                      data-tip={t("reorder")}
                      onPointerDown={(event) => reorder.down(event, item.id)}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                        event.preventDefault();
                        nudgeBoard(item.id, event.key === "ArrowUp" ? -1 : 1);
                      }}
                    >
                      <GripVertical />
                    </button>
                    {item.id === file.active ? (
                      <input
                        ref={titleRef}
                        aria-label={t("boardTitle")}
                        placeholder={t("untitled")}
                        value={item.title}
                        onChange={(event) => renameBoard(event.target.value)}
                      />
                    ) : (
                      <button type="button" className="board-name" onClick={() => openBoard(item.id)}>
                        {item.title.trim() || t("untitled")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-pressed={Boolean(item.pinned)}
                      aria-label={item.pinned ? t("unpin") : t("pin")}
                      data-tip={item.pinned ? t("unpin") : t("pin")}
                      onClick={() => pinBoard(item.id)}
                    >
                      <Pin />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="danger"
                aria-label={t("deleteBoard")}
                data-tip={t("deleteBoard")}
                aria-hidden={sideMin || undefined}
                disabled={bodyBroken || file.boards.length < 2}
                onClick={deleteBoard}
              >
                <Trash2 />
                <span>{t("deleteBoard")}</span>
              </button>
        </aside>
      )}
      <div
        className="slate-view"
        ref={view}
        onPointerDown={panDown}
        onPointerMove={panMove}
        onPointerUp={panEnd}
        onPointerCancel={panEnd}
        onLostPointerCapture={panEnd}
      >
        <div className="slate-fit" style={{ width: PAGE_W * zoom, height: PAGE_H * zoom }}>
        <div
          className="slate-page"
          ref={page}
          data-tool={mode}
          style={{ transform: `scale(${zoom})` }}
          onPointerDownCapture={downCapture}
          onPointerDown={down}
          onMouseDown={(event) => {
            // The new text box takes focus on pointerdown; the click's mousedown would blur it and drop it as empty.
            if (mode === "text" && event.target === event.currentTarget) event.preventDefault();
          }}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <svg className="slate-ink" width={PAGE_W} height={PAGE_H} aria-hidden="true">
            {(board.fills ?? []).map((item) => (
              <path
                key={item.id}
                d={loopsPath(item.loops)}
                fillRule="evenodd"
                fill={penPaint(item.color)}
                stroke={penPaint(item.color)}
                strokeWidth={PEN_SIZE}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {board.strokes.map((stroke) => (
              <Ink
                key={stroke.id}
                stroke={stroke}
                region={regions.get(`stroke:${stroke.id}`)}
                marked={selected.some((item) => item.kind === "stroke" && item.id === stroke.id)}
              />
            ))}
            {draft && <Ink stroke={draft} />}
            {board.shapes.map((shape) => (
              <Figure
                key={shape.id}
                shape={shape}
                region={regions.get(`shape:${shape.id}`)}
                marked={selected.some((item) => item.kind === "shape" && item.id === shape.id)}
              />
            ))}
            {shapeDraft && <Figure shape={shapeDraft} />}
          </svg>
          {board.texts.map((item) => (
            <TextBox
              key={item.id}
              item={item}
              writing={t("noteBody")}
              move={t("move")}
              onChange={(text) => changeText(item.id, text)}
              onRemove={() => removeText(item.id)}
              onFinish={endGesture}
              onDragDown={(event) => beginDrag(event, "text", item)}
              onDragMove={dragMove}
              onDragEnd={dragEnd}
            />
          ))}
          {board.images.map((item) => (
            <Picture
              key={item.id}
              item={item}
              url={urls[item.id] ?? ""}
              label={t("deleteNote")}
              resize={t("resizeImage")}
              onRemove={() => removeImage(item.id)}
              onDragDown={(event) => beginDrag(event, "image", item)}
              onDragMove={dragMove}
              onDragEnd={dragEnd}
              onResizeDown={(event) => beginResize(event, item)}
              onResizeMove={resizeMove}
              onResizeEnd={resizeEnd}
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
      </div>
      </div>
    </section>
  );
}

function isImageFile(file: File) {
  if (file.type.startsWith("image/")) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (IMAGE_EXT as readonly string[]).includes(ext);
}

function imageMime(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "ico") return "image/x-icon";
  return `image/${ext || "png"}`;
}

async function fileAt(path: string) {
  const data = await invoke<string>("read_board_image", { path });
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const name = path.split(/[/\\]/).pop() ?? "image";
  return new File([bytes], name, { type: imageMime(name) });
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
