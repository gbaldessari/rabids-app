import { disk } from "../services/store/store";

const GHOSTS = 10;
const LIFE_MS = 260;
const GAP_PX = 14;
const HUE_STEP = 40;
const CURSOR_URL = /url\("([^"]+)"\)\s+([\d.]+)\s+([\d.]+)/;
const KEY = "rabids-trail";

let enabled: boolean | null = null;

function on() {
  if (enabled === null) enabled = disk.getItem(KEY) !== "off";
  return enabled;
}

export function trailEnabled() {
  return on();
}

export function setTrailEnabled(value: boolean) {
  enabled = value;
  disk.setItem(KEY, value ? "on" : "off");
}

/** Afterimages of the current cursor that fade behind the pointer, shifting hue each step. */
export function startTrail() {
  const pool = Array.from({ length: GHOSTS }, () => {
    const ghost = document.createElement("img");
    ghost.className = "cursor-ghost";
    ghost.alt = "";
    ghost.setAttribute("aria-hidden", "true");
    document.body.append(ghost);
    return ghost;
  });
  let next = 0;
  let hue = 0;
  let last: { x: number; y: number } | null = null;
  let pending: PointerEvent | null = null;
  let frame = 0;

  const spawn = () => {
    frame = 0;
    const event = pending;
    pending = null;
    if (!event) return;
    const x = event.clientX;
    const y = event.clientY;
    if (last && Math.hypot(x - last.x, y - last.y) < GAP_PX) return;
    last = { x, y };
    const target = event.target instanceof Element ? event.target : document.documentElement;
    const match = CURSOR_URL.exec(getComputedStyle(target).cursor);
    if (!match) return;
    const ghost = pool[next];
    next = (next + 1) % GHOSTS;
    hue = (hue + HUE_STEP) % 360;
    if (ghost.dataset.src !== match[1]) {
      ghost.dataset.src = match[1];
      ghost.src = match[1];
    }
    ghost.style.transform = `translate(${x - Number(match[2])}px, ${y - Number(match[3])}px)`;
    ghost.style.filter = `hue-rotate(${hue}deg) saturate(1.8) brightness(1.15)`;
    ghost.getAnimations().forEach((item) => item.cancel());
    ghost.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: LIFE_MS, easing: "ease-out" });
  };

  const move = (event: PointerEvent) => {
    if (!on() || event.pointerType !== "mouse") return;
    pending = event;
    if (!frame) frame = requestAnimationFrame(spawn);
  };
  const leave = () => {
    last = null;
  };

  addEventListener("pointermove", move, true);
  document.documentElement.addEventListener("pointerleave", leave);
  return () => {
    removeEventListener("pointermove", move, true);
    document.documentElement.removeEventListener("pointerleave", leave);
    cancelAnimationFrame(frame);
    pool.forEach((ghost) => ghost.remove());
  };
}
