// One-off helper for MOTORWAY_VIAS in src/lib/data.ts.
// 1. Prints a point on each motorway's longest stretch, from OSRM routes that use it.
// 2. `node scripts/find-motorway-vias.mjs check lng,lat lng,lat lng,lat` compares a direct route with one forced through the middle point.
const osrm = async (coords, extra = "") =>
  (await (await fetch(`https://router.project-osrm.org/route/v1/driving/${coords.join(";")}?overview=false&steps=true${extra}`)).json()).routes ?? [];
const refKm = (r) => {
  const km = {};
  for (const leg of r.legs) for (const s of leg.steps) for (const ref of (s.ref ?? "").match(/[MN]\s?-?\d+/g) ?? []) km[ref] = (km[ref] ?? 0) + s.distance / 1000;
  return Object.entries(km).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v.toFixed(0)} km`).join(", ");
};
const line = (label, r) => console.log(label, `${(r.distance / 1000).toFixed(0)} km, ${(r.duration / 60).toFixed(0)} min:`, refKm(r));

if (process.argv[2] === "check") {
  const [a, via, b] = process.argv.slice(3);
  for (const [i, r] of (await osrm([a, b], "&alternatives=true")).entries()) line(`direct ${i + 1}`, r);
  line("via    ", (await osrm([a, via, b]))[0]);
} else {
  const trips = [
    ["74.3587,31.5204", "73.0479,33.6844"], // Lahore-Islamabad
    ["73.0479,33.6844", "71.5249,34.0151"], // Islamabad-Peshawar
    ["73.135,31.4504", "71.5249,30.1575"], // Faisalabad-Multan
    ["71.5249,30.1575", "68.8574,27.7052"], // Multan-Sukkur
  ];
  const best = new Map();
  for (const t of trips) for (const r of await osrm(t, "&alternatives=true")) for (const s of r.legs[0].steps) {
    const ref = (s.ref ?? "").match(/M\s?-?\d+/)?.[0]?.replace(/M\s?-?/, "M-");
    if (ref && (best.get(ref)?.distance ?? 0) < s.distance) best.set(ref, s);
  }
  for (const [ref, s] of best) {
    const mid = s.intersections[Math.floor(s.intersections.length / 2)].location;
    console.log(ref, `${(s.distance / 1000).toFixed(0)} km stretch, point lat,lng:`, mid[1].toFixed(4), mid[0].toFixed(4));
  }
}
