export type Band = readonly [top: number, bottom: number, dx: number];

export const SIZE = 32;
// The arrow is 25 of 32 units tall; the Windows arrow is about 19 of its 32 px.
const GLYPH = 0.75;
// Chromium drops cursor images larger than 128 px.
const MAX_PX = 128;

/** Rows of the cursor that stay in place when the bands are cut out. */
export function keptRows(bands: readonly Band[]): [number, number][] {
  const kept: [number, number][] = [];
  let y = 0;
  for (const [top, bottom] of [...bands].sort((a, b) => a[0] - b[0])) {
    if (top > y) kept.push([y, top]);
    y = Math.max(y, bottom);
  }
  if (y < SIZE) kept.push([y, SIZE]);
  return kept;
}

/** Image side in CSS px for a Windows pointer size. */
export function cursorPx(windowsSize: number) {
  return Math.round(Math.min(MAX_PX, Math.max(12, windowsSize * GLYPH)));
}

export function cursorSvg(px: number, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${SIZE} ${SIZE}">${body}</svg>`;
}

export function glitchFrame(inner: string, bands: readonly Band[], px: number) {
  const rect = ([top, bottom]: readonly [number, number] | Band) =>
    `<rect x="-8" y="${top}" width="${SIZE + 16}" height="${bottom - top}"/>`;
  const clips = bands.map((band, index) => `<clipPath id="g${index}">${rect(band)}</clipPath>`).join("");
  const moved = bands
    .map(([, , dx], index) => `<g clip-path="url(#g${index})"><g transform="translate(${dx} 0)">${inner}</g></g>`)
    .join("");
  return cursorSvg(
    px,
    `<defs><clipPath id="k">${keptRows(bands).map(rect).join("")}</clipPath>${clips}</defs><g clip-path="url(#k)">${inner}</g>${moved}`,
  );
}
