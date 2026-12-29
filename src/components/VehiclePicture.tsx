// A vehicle type's side view for its card. Decoration: the card's text names it.
import { bodyOutline, lineAt, roofLine, shapeOf, type XY } from "./vehicleShapes";

const points = (p: XY[]) => p.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join(" ");
const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

export function VehiclePicture({ vehicle, className = "h-16 w-full" }: { vehicle: string; className?: string }) {
  const s = shapeOf(vehicle), paint = css(s.colour), roof = roofLine(s);
  const rear = s.belt[0][0], front = s.belt.at(-1)![0], top = Math.max(...roof.map(([, y]) => y));
  const skin = roof.filter(([, y]) => y > top - 0.14); // the painted roof over the dark glass
  const post = (s.roof[1][0] + s.roof[3][0]) / 2;
  return (
    <svg viewBox="-2.5 -2.2 5 2.3" className={className} aria-hidden="true">
      <ellipse cx="0" cy="0" rx={front} ry="0.07" fill="#062b36" opacity="0.18" />
      <polygon points={points(roof)} fill="#122a33" stroke="#122a33" strokeWidth="0.04" strokeLinejoin="round" />
      <line x1={post} x2={post} y1={-lineAt(s.belt, post)} y2={-lineAt(s.roof, post)} stroke={paint} strokeWidth="0.07" />
      <polyline points={points(skin)} fill="none" stroke={paint} strokeWidth="0.1" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points={points(bodyOutline(s))} fill={paint} stroke="#062b36" strokeOpacity="0.2" strokeWidth="0.03" />
      <line x1={rear + 0.35} x2={front - 0.5} y1={-s.sill - 0.42} y2={-s.sill - 0.38} stroke="#fff" strokeOpacity="0.4" strokeWidth="0.03" strokeLinecap="round" />
      <rect x={front - 0.36} y={0.12 - lineAt(s.belt, front)} width="0.3" height="0.07" rx="0.035" fill="#fff8e6" />
      <rect x={rear + 0.05} y={0.14 - lineAt(s.belt, rear)} width="0.2" height="0.08" rx="0.04" fill="#b3202c" />
      {s.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy={-s.r} r={s.r + 0.05} fill="#0a1c23" />
          <circle cx={x} cy={-s.r} r={s.r * 0.66} fill="#d5dee1" />
          <circle cx={x} cy={-s.r} r={s.r * 0.44} fill="none" stroke="#6b7f87" strokeWidth={s.r * 0.24} strokeDasharray={`${s.r * 0.276}`} />
          <circle cx={x} cy={-s.r} r={s.r * 0.14} fill="#6b7f87" />
        </g>
      ))}
    </svg>
  );
}
