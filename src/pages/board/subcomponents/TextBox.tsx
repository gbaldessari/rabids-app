import { PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";
import { BoardText } from "../../../services/board/board";

export function TextBox({
  item,
  writing,
  move,
  onChange,
  onRemove,
  onFinish,
  onDragDown,
  onDragMove,
  onDragEnd,
}: {
  item: BoardText;
  writing: string;
  move: string;
  onChange: (text: string) => void;
  onRemove: () => void;
  onFinish: () => void;
  onDragDown: (event: ReactPointerEvent) => void;
  onDragMove: (event: ReactPointerEvent) => void;
  onDragEnd: () => void;
}) {
  return (
    <div className="slate-note" style={{ left: item.x, top: item.y }}>
      <div
        className="slate-grip"
        role="button"
        aria-label={move}
        title={move}
        onPointerDown={onDragDown}
        // A blur mid-drag would close the move in history before it ends.
        onMouseDown={(event) => event.preventDefault()}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
      >
        <GripVertical />
      </div>
      <textarea
        id={`slate-text-${item.id}`}
        className="slate-text"
        aria-label={writing}
        value={item.text}
        rows={1}
        onPointerDown={(event) => event.stopPropagation()}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => {
          onFinish();
          if (!item.text.trim()) onRemove();
        }}
      />
    </div>
  );
}
