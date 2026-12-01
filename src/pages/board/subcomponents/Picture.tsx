import { PointerEvent as ReactPointerEvent } from "react";
import { Trash2 } from "lucide-react";
import { BoardImage } from "../../../services/board/board";

export function Picture({
  item,
  url,
  label,
  onRemove,
  resize,
  onDragDown,
  onDragMove,
  onDragEnd,
  onResizeDown,
  onResizeMove,
  onResizeEnd,
}: {
  item: BoardImage;
  url: string;
  label: string;
  resize: string;
  onRemove: () => void;
  onDragDown: (event: ReactPointerEvent) => void;
  onDragMove: (event: ReactPointerEvent) => void;
  onDragEnd: () => void;
  onResizeDown: (event: ReactPointerEvent) => void;
  onResizeMove: (event: ReactPointerEvent) => void;
  onResizeEnd: () => void;
}) {
  return (
    <div
      className="slate-image"
      style={{ left: item.x, top: item.y, width: item.w, height: item.h }}
      onPointerDown={onDragDown}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
    >
      {url ? <img src={url} alt="" draggable={false} /> : <div className="slate-missing" />}
      <button type="button" className="icon-btn" aria-label={label} title={label} onPointerDown={(event) => event.stopPropagation()} onClick={onRemove}>
        <Trash2 />
      </button>
      <div
        className="slate-resize"
        role="button"
        aria-label={resize}
        title={resize}
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
      />
    </div>
  );
}
