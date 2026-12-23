// A vehicle type's side view for its card. Decoration: the card's text names it.
import { bodyOutline, shapeOf, windowPanes, type XY } from "./vehicleShapes";

const points = (p: XY[]) => p.map(([x, y]) => `${x},${-y}`).join(" ");
const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

export function VehiclePicture({ vehicle }: { vehicle: string }) {
  const s = shapeOf(vehicle), paint = css(s.colour);
  const rear = s.body[1][0], front = s.body.at(-1)![0], low = s.body[0][1];
  return (
    <svg viewBox="-2.5 -2.15 5 2.25" className="h-14 w-full" aria-hidden="true">
      <ellipse cx="0" cy="0" rx="2.3" ry="0.08" fill="var(--ink)" opacity="0.14" />
      <g fill={paint} stroke={paint} strokeWidth="0.1" strokeLinejoin="round">
        <polygon points={points(s.cabin)} />
        <polygon points={points(bodyOutline(s))} />
      </g>
      {windowPanes(s).map((w, i) => <polygon key={i} points={points(w)} fill="#26323a" stroke="#26323a" strokeWidth="0.05" strokeLinejoin="round" />)}
      <rect x={front - 0.24} y={-low - 0.42} width="0.24" height="0.13" rx="0.05" fill="#fff1d6" />
      <rect x={rear} y={-low - 0.48} width="0.14" height="0.2" rx="0.04" fill="#c0392b" />
      {s.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy={-s.r} r={s.r} fill="#1d2420" />
          <circle cx={x} cy={-s.r} r={s.r * 0.58} fill="#c9d0cd" />
          <circle cx={x} cy={-s.r} r={s.r * 0.18} fill="#56616b" />
        </g>
      ))}
    </svg>
  );
}
