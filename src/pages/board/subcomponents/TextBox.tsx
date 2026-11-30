import { BoardText } from "../../../services/board/board";

export function TextBox({
  item,
  writing,
  onChange,
  onRemove,
  onFinish,
}: {
  item: BoardText;
  writing: string;
  onChange: (text: string) => void;
  onRemove: () => void;
  onFinish: () => void;
}) {
  return (
    <textarea
      id={`slate-text-${item.id}`}
      className="slate-text"
      style={{ left: item.x, top: item.y }}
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
  );
}
