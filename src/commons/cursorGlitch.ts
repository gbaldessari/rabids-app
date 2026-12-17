import { invoke } from "@tauri-apps/api/core";
import { disk } from "../services/store/store";
import { Band, cursorPx, cursorSvg, glitchFrame, SIZE } from "./cursorShape";
import cell from "./cursors/cell.svg?raw";
import crosshair from "./cursors/crosshair.svg?raw";
import arrow from "./cursors/default.svg?raw";
import grab from "./cursors/grab.svg?raw";
import grabbing from "./cursors/grabbing.svg?raw";
import pointer from "./cursors/pointer.svg?raw";
import nwse from "./cursors/resize-nwse.svg?raw";
import text from "./cursors/text.svg?raw";

const CURSORS = [
  ["--cur-default", arrow, 3, 2, "auto"],
  ["--cur-pointer", pointer, 12, 3, "pointer"],
  ["--cur-text", text, 16, 16, "text"],
  ["--cur-crosshair", crosshair, 16, 16, "crosshair"],
  ["--cur-cell", cell, 16, 16, "cell"],
  ["--cur-grab", grab, 15, 15, "grab"],
  ["--cur-grabbing", grabbing, 16, 18, "grabbing"],
  ["--cur-nwse", nwse, 16, 16, "nwse-resize"],
] as const;
export const MIN_CURSOR = 16;
export const MAX_CURSOR = 160;
const KEY = "rabids-cursor-size";
// Two cuts, like the logo's glitch-a: a slice jumps one way, then another slice jumps back.
const FRAMES: readonly (readonly Band[])[] = [
  [
    [5, 12, -3],
    [18, 23, 3],
  ],
  [
    [13, 19, 3],
    [2, 6, -2],
  ],
];
const FRAME_MS = 110;

let cursors: { name: string; still: string; frames: string[] }[] = [];

function build(windowsSize: number) {
  const px = cursorPx(windowsSize);
  const scale = px / SIZE;
  cursors = CURSORS.map(([name, file, x, y, fallback]) => {
    const inner = file.slice(file.indexOf(">") + 1, file.lastIndexOf("</svg>"));
    const value = (body: string) =>
      `url("data:image/svg+xml,${encodeURIComponent(body)}") ${Math.round(x * scale)} ${Math.round(y * scale)}, ${fallback}`;
    return { name, still: value(cursorSvg(px, inner)), frames: FRAMES.map((bands) => value(glitchFrame(inner, bands, px))) };
  });
  settle();
}

function settle() {
  cursors.forEach((item) => document.documentElement.style.setProperty(item.name, item.still));
}

export function savedCursorSize(): number | null {
  const value = Number(disk.getItem(KEY));
  return value >= MIN_CURSOR && value <= MAX_CURSOR ? value : null;
}

export function windowsCursorSize() {
  return invoke<number>("cursor_size").catch(() => SIZE);
}

/** `null` follows the Windows pointer size. */
export async function setCursorSize(value: number | null) {
  if (value === null) disk.removeItem(KEY);
  else disk.setItem(KEY, String(value));
  build(value ?? (await windowsCursorSize()));
}

export function applyCursorSize() {
  return setCursorSize(savedCursorSize());
}

/** Every few seconds the cursor tears into slices for two frames, then settles. */
export function startCursorGlitch() {
  const timers: number[] = [];
  const show = (index: number) =>
    cursors.forEach((item) => document.documentElement.style.setProperty(item.name, item.frames[index]));
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
  const run = () => {
    timers.length = 0;
    if (!document.hidden && cursors.length) {
      show(0);
      later(FRAME_MS, () => show(1));
      later(FRAME_MS * 2, settle);
    }
    later(4000 + Math.random() * 5000, run);
  };
  later(3000, run);
  return () => {
    timers.forEach((id) => clearTimeout(id));
    settle();
  };
}
