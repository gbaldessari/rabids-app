import { PointerEvent as ReactPointerEvent, useRef } from "react";
import { timelineGrab } from "../../services/media/timeline";

export function Timeline({
  duration,
  start,
  end,
  now,
  disabled,
  label,
  onStart,
  onEnd,
  onSeek,
}: {
  duration: number;
  start: number;
  end: number;
  now: number;
  disabled: boolean;
  label: string;
  onStart: (seconds: number) => void;
  onEnd: (seconds: number) => void;
  onSeek: (seconds: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<"start" | "end" | "seek" | null>(null);
  const pct = (seconds: number) => `${duration ? (Math.min(duration, Math.max(0, seconds)) / duration) * 100 : 0}%`;

  function secondsAt(event: ReactPointerEvent) {
    const rect = bar.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return ratio * duration;
  }

  function apply(mode: "start" | "end" | "seek", time: number) {
    if (mode === "start") onStart(Math.max(0, Math.min(time, end - 0.05)));
    else if (mode === "end") onEnd(Math.min(duration, Math.max(time, start + 0.05)));
    else onSeek(Math.max(0, Math.min(duration, time)));
  }

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (!duration || disabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const px = (seconds: number) => (seconds / duration) * rect.width;
    const mode = timelineGrab(x, px(start), px(end));
    drag.current = mode;
    apply(mode, secondsAt(event));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone. The move events still update the range.
    }
  }

  return (
    <div
      className="timeline"
      ref={bar}
      role="group"
      aria-label={label}
      onPointerDown={down}
      onPointerMove={(event) => {
        if (drag.current) apply(drag.current, secondsAt(event));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <span className="timeline-range" style={{ left: pct(start), width: pct(Math.max(0, end - start)) }} />
      <span className="timeline-play" style={{ left: pct(now) }} />
      <span className="timeline-knob" style={{ left: pct(start) }} />
      <span className="timeline-knob" style={{ left: pct(end) }} />
    </div>
  );
}
