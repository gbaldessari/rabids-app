export function rootZoom() {
  const root = document.getElementById("root");
  const zoom = Number.parseFloat(root ? getComputedStyle(root).getPropertyValue("zoom") : "");
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

export type DropBox = { left: number; top: number; right: number; bottom: number; width: number; height: number };

// Tauri reports physical pixels. CSS zoom scales the box the page measures.
export function dropHits(rect: DropBox, position: { x: number; y: number }, devicePixelRatio: number, zoom: number) {
  if (rect.width <= 0 || rect.height <= 0) return false;
  const scale = devicePixelRatio > 0 ? devicePixelRatio : 1;
  const factor = zoom > 0 ? zoom : 1;
  const x = (position.x / scale) * factor;
  const y = (position.y / scale) * factor;
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export function acceptedPaths(paths: readonly string[], exts: readonly string[]) {
  const allow = new Set(exts.map((ext) => ext.toLowerCase()));
  return paths.filter((path) => {
    const base = path.split(/[/\\]/).pop() ?? path;
    const dot = base.lastIndexOf(".");
    const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
    return allow.has(ext);
  });
}

export function firstAccepted(paths: readonly string[], exts: readonly string[]) {
  return acceptedPaths(paths, exts)[0] ?? null;
}
