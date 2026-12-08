import { place } from "./Tooltip.tsx";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

const below = place(rect(100, 100, 40, 20), 60, 24, 800, 600);
check(below.left === 90 && below.top === 126, "centered below");
check(place(rect(780, 100, 20, 20), 60, 24, 800, 600).left === 734, "kept inside the right edge");
check(place(rect(0, 100, 20, 20), 60, 24, 800, 600).left === 6, "kept inside the left edge");
check(place(rect(100, 570, 40, 20), 60, 24, 800, 600).top === 540, "flipped above at the bottom");

// One button at the right edge of a 1920 px screen with zoom 1.12, measured in screen px and in #root px.
const z = 1.12;
const screen = place(rect(1900, 100, 20, 20), 100 * z, 24 * z, 1920, 1080, z, z);
const local = place(rect(1900 / z, 100 / z, 20 / z, 20 / z), 100, 24, 1920, 1080, 1, z);
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
check(near(screen.left, local.left) && near(screen.top, local.top), "same spot whether rects are zoomed or not");
check(near(screen.left * z + 100 * z, 1920 - 6 * z), "kept inside the screen under zoom");
check(near(place(rect(1000, 100, 50, 20), 112, 24, 1920, 1080, z, z).left * z, 969), "centered under zoom");
