import { RefObject, useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { inApp } from "../command";
import { dropHits, firstAccepted } from "../dropHit";

function rootZoom() {
  const root = document.getElementById("root");
  const zoom = Number.parseFloat(root ? getComputedStyle(root).getPropertyValue("zoom") : "");
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

export function useFileDrop(
  zone: RefObject<HTMLElement | null>,
  exts: readonly string[],
  onFile: (path: string) => void,
  onReject: () => void,
  enabled: boolean,
) {
  const [hot, setHot] = useState(false);
  const file = useRef(onFile);
  const reject = useRef(onReject);
  const kinds = useRef(exts);
  const armed = useRef(false);
  file.current = onFile;
  reject.current = onReject;
  kinds.current = exts;

  useEffect(() => {
    const el = zone.current;
    if (!el || !enabled) return;
    const over = (event: DragEvent) => {
      if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
      event.preventDefault();
      setHot(true);
    };
    const leave = (event: DragEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && el.contains(next)) return;
      setHot(false);
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setHot(false);
      const dropped = event.dataTransfer?.files?.[0] as (File & { path?: string }) | undefined;
      if (!dropped) return;
      // The webview drop has no path; the Tauri event carries the real one.
      if (inApp() && !dropped.path) return;
      const path = firstAccepted([dropped.path || dropped.name], kinds.current);
      if (path) file.current(path);
      else reject.current();
    };
    el.addEventListener("dragenter", over);
    el.addEventListener("dragover", over);
    el.addEventListener("dragleave", leave);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("dragenter", over);
      el.removeEventListener("dragover", over);
      el.removeEventListener("dragleave", leave);
      el.removeEventListener("drop", drop);
      setHot(false);
    };
  }, [enabled, zone]);

  useEffect(() => {
    if (!enabled || !inApp()) return;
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
        if (payload.type === "leave") {
          armed.current = false;
          setHot(false);
          return;
        }
        const inside = dropHits(el.getBoundingClientRect(), payload.position, window.devicePixelRatio, rootZoom());
        if (payload.type === "enter") armed.current = firstAccepted(payload.paths, kinds.current) !== null;
        if (payload.type !== "drop") {
          setHot(armed.current && inside);
          return;
        }
        armed.current = false;
        setHot(false);
        if (!inside) return;
        const path = firstAccepted(payload.paths, kinds.current);
        if (path) file.current(path);
        else reject.current();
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
  }, [enabled, zone]);

  return hot;
}
