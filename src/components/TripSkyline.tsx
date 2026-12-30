// Behind the estimate: the trip at nightfall, start on one side and destination on the other. The hills rise where the
// road's own land rises, the lit windows stand where it passes through towns, and the traveller's vehicle drives in.
// Colours stay dark enough for the white and light blue text that lies over them.
import type { CSSProperties } from "react";
import type { Land } from "@/lib/trip.ts";
import { along, cell, noise } from "./land";
import { VehiclePicture } from "./VehiclePicture";

const W = 1600, H = 420, STEP = 10;
const RIDGES = [ // farthest first. base: height on level ground; up: how much the land's rise adds
  { base: 60, up: 300, wide: 170, z: 3, fill: "#35525e" },
  { base: 38, up: 165, wide: 120, z: 41, fill: "#1a4757" },
  { base: 24, up: 60, wide: 90, z: 77, fill: "#0a3644" },
];
const heightAt = (land: Land, { base, up, wide, z }: (typeof RIDGES)[number], x: number) => {
  const rough = 0.6 * noise(x / wide, z) + 0.28 * noise(x / (wide / 2.6), z + 9) + 0.12 * noise(x / (wide / 7), z + 21);
  return base * (0.6 + rough) + up * along(land.rise, x / W) * (0.25 + rough);
};
const ridge = (land: Land, r: (typeof RIDGES)[number]) =>
  `M0 ${H}${Array.from({ length: W / STEP + 1 }, (_, i) => `L${i * STEP} ${(H - heightAt(land, r, i * STEP)).toFixed(1)}`).join("")}L${W} ${H}Z`;

// Buildings across the width, only where there is a town; taller where it is denser.
const BUILDING = 26;
function buildings(land: Land) {
  return Array.from({ length: Math.floor(W / BUILDING) }, (_, i) => {
    const town = along(land.town, (i + 0.5) / (W / BUILDING));
    return { x: i * BUILDING, w: BUILDING - 4 - cell(i, 5) * 7, h: 26 + town * (18 + cell(i, 1) * 74), show: town > 0.35 && cell(i, 2) < 0.35 + town * 0.6, i };
  }).filter((b) => b.show);
}

export function TripSkyline({ land, vehicle }: { land: Land; vehicle: string }) {
  return (
    // Mirrored whole for Urdu, so positions inside are physical (left, right), not start and end.
    <div className="absolute inset-0 -z-10 overflow-hidden rtl:-scale-x-100" aria-hidden="true">
      <div className="dusk absolute inset-0" />
      <svg className="absolute inset-x-0 bottom-14 h-[420px] w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <path d={ridge(land, RIDGES[0])} fill={RIDGES[0].fill} />
        <path d={ridge(land, RIDGES[1])} fill={RIDGES[1].fill} />
        {buildings(land).map(({ x, w, h, i }) => (
          <g key={i}>
            <rect x={x} y={H - h} width={w} height={h} fill="#0b2f3b" />
            {Array.from({ length: Math.floor((h - 14) / 11) * 2 }, (_, k) => cell(i * 7 + k, 11) < 0.45 && (
              <rect key={k} x={x + 4 + (k % 2) * (w / 2 - 1)} y={H - h + 6 + Math.floor(k / 2) * 11} width="4" height="5" fill="#ffc22e" opacity={0.35 + cell(i, k) * 0.5} />
            ))}
          </g>
        ))}
        <path d={ridge(land, RIDGES[2])} fill={RIDGES[2].fill} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-14 bg-[#3a5661]"><span className="lane-x absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 opacity-80 [animation:none]" /></div>
      <div className="arrive absolute right-[7%] bottom-3 w-28" style={{ "--far": "-86vw" } as CSSProperties}>
        <span className="headlights absolute bottom-1 left-[92%] h-9 w-44" />
        <VehiclePicture vehicle={vehicle} className="relative w-full" />
      </div>
    </div>
  );
}
