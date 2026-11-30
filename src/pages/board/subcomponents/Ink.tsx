import { penPaint, Stroke } from "../../../services/board/board";

export function Ink({ stroke, marked }: { stroke: Stroke; marked?: boolean }) {
  const paint = penPaint(stroke.color);
  if (stroke.points.length < 2) {
    const point = stroke.points[0];
    return <circle cx={point.x} cy={point.y} r={stroke.size / 2} fill={paint} />;
  }
  const points = stroke.points.map((point) => `${point.x},${point.y}`).join(" ");
  return (
    <g>
      {marked && <polyline points={points} fill="none" stroke="#67f7ff" strokeWidth={stroke.size + 6} strokeLinecap="round" strokeLinejoin="round" />}
      {stroke.fill && <polygon points={points} fill={penPaint(stroke.fill)} stroke="none" />}
      <polyline points={points} fill="none" stroke={paint} strokeWidth={stroke.size} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
