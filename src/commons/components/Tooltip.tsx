import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { rootZoom } from "../dropHit";

const DELAY_MS = 450;
const GAP = 6;

type Tip = { text: string; anchor: DOMRect };

// Takes over every title in the app so the hint can match the theme.
function tipOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[title], [data-tip]");
  if (!el) return null;
  const title = el.getAttribute("title");
  if (title !== null) {
    el.removeAttribute("title");
    if (title) el.dataset.tip = title;
    else delete el.dataset.tip;
    if (title && !el.hasAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title);
  }
  return el.dataset.tip ? el : null;
}

// The big-screen zoom on #root scales left/top, and some WebView2 builds also scale the rects, others not.
// scale is rect px per CSS px of the tip itself, so the math works in rect px and converts at the end.
export function place(anchor: DOMRect, width: number, height: number, viewW: number, viewH: number, scale = 1, zoom = 1) {
  const g = GAP * scale;
  const w = (viewW * scale) / zoom;
  const h = (viewH * scale) / zoom;
  const left = Math.max(g, Math.min(anchor.left + anchor.width / 2 - width / 2, w - width - g));
  const below = anchor.bottom + g;
  const top = below + height + g > h ? Math.max(g, anchor.top - height - g) : below;
  return { left: left / scale, top: top / scale };
}

export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const over = (event: PointerEvent) => {
      const el = tipOf(event.target);
      if (el === current) return;
      hide();
      if (!el || event.pointerType === "touch") return;
      current = el;
      timer = window.setTimeout(() => {
        if (current === el && el.isConnected) setTip({ text: el.dataset.tip ?? "", anchor: el.getBoundingClientRect() });
      }, DELAY_MS);
    };
    window.addEventListener("pointerover", over, true);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerover", over, true);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const rect = el.getBoundingClientRect();
    const zoom = rootZoom();
    // offsetWidth is rounded, so snap the ratio to the only two values it can be.
    const ratio = el.offsetWidth ? rect.width / el.offsetWidth : 1;
    const scale = Math.abs(ratio - zoom) < Math.abs(ratio - 1) ? zoom : 1;
    const { left, top } = place(tip.anchor, rect.width, rect.height, window.innerWidth, window.innerHeight, scale, zoom);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} className="tooltip" role="tooltip">
      {tip.text}
    </div>
  );
}
