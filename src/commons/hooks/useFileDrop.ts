import { RefObject, useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { inApp } from "../command";
import { acceptedPaths, dropHits, firstAccepted } from "../dropHit";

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

  function deliver(paths: readonly string[]) {
    const accepted = acceptedPaths(paths, kinds.current);
    if (accepted.length === 0) reject.current();
    else accepted.forEach((path) => file.current(path));
  }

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
      const dropped = [...(event.dataTransfer?.files ?? [])] as (File & { path?: string })[];
      if (dropped.length === 0) return;
      // The webview drop has no path; the Tauri event carries the real one.
      if (inApp() && dropped.every((item) => !item.path)) return;
      deliver(dropped.map((item) => item.path || item.name));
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
        deliver(payload.paths);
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
