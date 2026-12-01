import { arrowEnd, PEN_SIZE, penPaint, shapeFrame, BoardShape } from "../../../services/board/board";

function arrowHead(x2: number, y2: number, angle: number, size: number) {
  const left = angle + Math.PI * 0.82;
  const right = angle - Math.PI * 0.82;
  return `${x2},${y2} ${x2 + Math.cos(left) * size},${y2 + Math.sin(left) * size} ${x2 + Math.cos(right) * size},${y2 + Math.sin(right) * size}`;
}

export function Figure({ shape, marked, region }: { shape: BoardShape; marked?: boolean; region?: string }) {
  const stroke = marked ? "#67f7ff" : penPaint(shape.color);
  const fill = shape.fill ? penPaint(shape.fill) : "none";
  if (shape.kind === "line") {
    return (
      <line
        x1={shape.x}
        y1={shape.y}
        x2={shape.x + shape.w}
        y2={shape.y + shape.h}
        stroke={stroke}
        strokeWidth={PEN_SIZE}
        strokeLinecap="round"
      />
    );
  }
  if (shape.kind === "arrow") {
    const x2 = shape.x + shape.w;
    const y2 = shape.y + shape.h;
    const end = arrowEnd(shape.x, shape.y, x2, y2);
    const angle = Math.atan2(shape.h, shape.w);
    return (
      <g>
        <line x1={shape.x} y1={shape.y} x2={end.x} y2={end.y} stroke={stroke} strokeWidth={PEN_SIZE} strokeLinecap="butt" />
        <polygon points={arrowHead(x2, y2, angle, end.size)} fill={stroke} />
      </g>
    );
  }
  const framed = shapeFrame(shape);
  if (framed.w <= 0 || framed.h <= 0) return null;
  const cut = Boolean(region && shape.fill);
  const body =
    framed.kind === "ellipse" ? (
      <ellipse
        cx={framed.x + framed.w / 2}
        cy={framed.y + framed.h / 2}
        rx={framed.w / 2}
        ry={framed.h / 2}
        fill={cut ? "none" : fill}
        stroke={stroke}
        strokeWidth={PEN_SIZE}
      />
    ) : (
      <rect x={framed.x} y={framed.y} width={framed.w} height={framed.h} fill={cut ? "none" : fill} stroke={stroke} strokeWidth={PEN_SIZE} />
    );
  if (!cut || !region) return body;
  return (
    <g>
      <path d={region} fillRule="evenodd" fill={fill} stroke="none" />
      {body}
    </g>
  );
}
