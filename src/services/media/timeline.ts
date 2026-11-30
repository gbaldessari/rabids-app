/** Nearest mark wins inside the slop, so a short span can still grab its end. */
export function timelineGrab(
  x: number,
  startPx: number,
  endPx: number,
  slop = 14,
): "start" | "end" | "seek" {
  const startDist = Math.abs(x - startPx);
  const endDist = Math.abs(x - endPx);
  if (startDist > slop && endDist > slop) return "seek";
  return startDist <= endDist ? "start" : "end";
}
