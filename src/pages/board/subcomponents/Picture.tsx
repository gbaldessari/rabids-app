import { PointerEvent as ReactPointerEvent } from "react";
import { Trash2 } from "lucide-react";
import { BoardImage } from "../../../services/board/board";

export function Picture({
  item,
  url,
  label,
  onRemove,
  onDragDown,
  onDragMove,
  onDragEnd,
}: {
  item: BoardImage;
  url: string;
  label: string;
  onRemove: () => void;
  onDragDown: (event: ReactPointerEvent) => void;
  onDragMove: (event: ReactPointerEvent) => void;
  onDragEnd: () => void;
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
    </div>
  );
}
