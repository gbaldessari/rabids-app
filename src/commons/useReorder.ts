import { PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import { moveWithin, Ranked } from "./order";

function rowAt(x: number, y: number, root: Element, fromId: string): string | null {
  const from = root.querySelector<HTMLElement>(`[data-order-id="${CSS.escape(fromId)}"]`);
  if (!from) return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const row = el.closest<HTMLElement>("[data-order-id]");
    if (!row || !root.contains(row)) continue;
    const id = row.dataset.orderId ?? "";
    if (!id || id === fromId) continue;
    if ((row.dataset.pinned === "true") !== (from.dataset.pinned === "true")) return null;
    return id;
  }
  return null;
}

// Pointer events, not HTML drag. The desktop window takes HTML drags for file drops, so dragstart never fires there.
export function useReorder<T extends Ranked>(items: T[], apply: (next: T[]) => void) {
  const itemsRef = useRef(items);
  const applyRef = useRef(apply);
  const [over, setOver] = useState<string | null>(null);
  itemsRef.current = items;
  applyRef.current = apply;

  function down(event: ReactPointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const root = event.currentTarget.closest("[data-order-scope]");
    document.documentElement.dataset.reordering = "";
    const hover = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      const to = root ? rowAt(ev.clientX, ev.clientY, root, id) : null;
      setOver((prev) => (prev === to ? prev : to));
    };
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      window.removeEventListener("pointermove", hover);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      const to = root ? rowAt(ev.clientX, ev.clientY, root, id) : null;
      setOver(null);
      delete document.documentElement.dataset.reordering;
      if (!to) return;
      const next = moveWithin(itemsRef.current, id, to);
      if (next !== itemsRef.current) applyRef.current(next);
    };
    window.addEventListener("pointermove", hover);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  return { down, over };
}
