// The travellers beside their vehicle, one figure each, to scale (units are metres). Decoration: the counter says the number.
import { VehiclePicture } from "./VehiclePicture";

const HEIGHTS = [1.74, 1.62, 1.2, 1.0, 1.68, 1.4, 1.78, 1.58, 1.1, 1.66]; // grown-ups and children
const CLOTHES = ["#e4573d", "#0c4a5b", "#ffc22e", "#3f9b72", "#5b6fd0", "#8a5ab0", "#1f7a8c"];
const SKIN = ["#8d5a3b", "#c68b62", "#a8714b", "#e0ac84"];
const ROW = 10, WIDE = 9, GAP = 0.66;

function Person({ i, x, y }: { i: number; x: number; y: number }) {
  const h = HEIGHTS[i % HEIGHTS.length], head = 0.11 + h * 0.025, hip = h * 0.46, neck = h - head * 2.1;
  return (
    <g className="appear" transform={`translate(${x} ${y})`}>
      <ellipse rx="0.27" ry="0.05" fill="#062b36" opacity="0.18" />
      <path d={`M-0.09 0V${-hip}M0.09 0V${-hip}`} stroke="#1d3a45" strokeWidth="0.14" strokeLinecap="round" />
      <path d={`M-0.22 ${-neck + 0.12}V${-hip}M0.22 ${-neck + 0.12}V${-hip}`} stroke={SKIN[i % SKIN.length]} strokeWidth="0.09" strokeLinecap="round" />
      <rect x="-0.19" y={-neck} width="0.38" height={neck - hip + 0.08} rx="0.13" fill={CLOTHES[i % CLOTHES.length]} />
      <circle cy={-h + head} r={head} fill={SKIN[i % SKIN.length]} />
      <path d={`M${-head} ${-h + head}a${head} ${head} 0 0 1 ${head * 2} 0z`} fill="#2a1c16" />
    </g>
  );
}

export function GroupPicture({ people, vehicle }: { people: number; vehicle: string }) {
  const back = Math.max(0, people - ROW); // the second row, standing behind
  const at = (i: number) => 0.6 + i * GAP;
  return (
    <svg viewBox={`0 -3.3 ${WIDE} 3.8`} className="absolute inset-x-0 bottom-0 w-full overflow-visible rtl:-scale-x-100" aria-hidden="true">
      {/* Drawn above the frame too: a taller card shows more sky and mountain, a short one only the road. */}
      <circle cx="7.3" cy="-5.3" r="0.45" fill="#ffc22e" />
      <g fill="#fff">
        <path d="M1 -5.2a0.3 0.3 0 0 1 0.3 -0.3a0.45 0.45 0 0 1 0.85 -0.1a0.35 0.35 0 0 1 0.55 0.4z" />
        <path d="M4.6 -5.9a0.25 0.25 0 0 1 0.25 -0.25a0.38 0.38 0 0 1 0.72 -0.08a0.3 0.3 0 0 1 0.46 0.33z" />
      </g>
      <path d="M0 -2.6L1.5 -3.7L2.7 -2.9L4.5 -4.5L6.2 -3L7.4 -3.8L9 -2.7V0H0z" fill="#d3e4e6" />
      <path d="M3.83 -3.9L4.5 -4.5L5.18 -3.9L4.8 -4L4.5 -3.75L4.2 -4z" fill="#fff" />
      <path d="M0 -1.25C1.4 -2.1 2.6 -2 4 -1.4S7 -2.2 9 -1.3V0H0z" fill="#c3dcd6" />
      <path d="M0 -0.85C2 -1.4 3.6 -0.9 5.2 -1.1S8 -1.3 9 -0.9V0H0z" fill="#a4cbb6" />
      <rect y="-0.45" width={WIDE} height="0.95" fill="#3b525c" />
      <path d={`M0 0.32H${WIDE}`} stroke="#ffc22e" strokeWidth="0.05" strokeDasharray="0.5 0.35" />
      <svg x="3.9" y="-2.45" width="5" height="2.3"><VehiclePicture vehicle={vehicle} className="" /></svg>
      {Array.from({ length: back }, (_, i) => <Person key={`b${i}`} i={i + ROW} x={at(i) + GAP / 2} y={-0.28} />)}
      {Array.from({ length: Math.min(people, ROW) }, (_, i) => <Person key={i} i={i} x={at(i)} y={0.1} />)}
    </svg>
  );
}
