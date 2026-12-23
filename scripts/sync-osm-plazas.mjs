// Fetch toll booth locations in Pakistan from OpenStreetMap (open data, ODbL) via the Overpass API
// and write the barrier plazas that sit on national highways (N-*) to supabase/plazas.sql for review.
// Motorway booths are skipped: motorways are charged by distance, not per booth.
//
// Run: node scripts/sync-osm-plazas.mjs [car_fare] [wagon_fare]
// ponytail: run by hand a few times a year; not worth a scheduler while plazas rarely move.
import { writeFile } from "node:fs/promises";

const CAR_FARE = Number(process.argv[2] ?? 100); // national highway barrier rate, July 2026 (estimate until checked)
const WAGON_FARE = process.argv[3] ? Number(process.argv[3]) : null;
const QUERY = `[out:json][timeout:120];
area["ISO3166-1"="PK"][admin_level=2]->.pk;
node["barrier"="toll_booth"](area.pk)->.booths;
.booths out body;
way(bn.booths)["highway"]->.w;
.w out body;
node(w.w);
out skel qt;`;

// Public Overpass instances; the next is tried when one is busy.
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
let elements;
for (const server of SERVERS) {
  const res = await fetch(server, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "pakistan-travel-cost-sync/1.0" },
    body: new URLSearchParams({ data: QUERY }),
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (res.ok && text.trimStart().startsWith("{")) { ({ elements } = JSON.parse(text)); break; }
  console.warn(`${server}: HTTP ${res.status}, ${text.slice(0, 200).replace(/\s+/g, " ")}`);
}
if (!elements) throw new Error("All Overpass servers are busy. Try again later.");

const booths = elements.filter((e) => e.type === "node" && e.tags?.barrier === "toll_booth");
const ways = elements.filter((e) => e.type === "way" && e.tags);
const refOf = (tags) => (tags.ref ?? "").match(/\b([MNE])\s?-?\s?(\d{1,3})\b/)?.slice(1).join("-") ?? null;

const coords = new Map(elements.filter((e) => e.type === "node").map((n) => [n.id, n]));
const toRad = (d) => (d * Math.PI) / 180;
// Direction the road runs through the booth, 0–180° (either way along it). Lets the app tell a car driving
// through the plaza from a car crossing over it on a bridge.
const axisAt = (way, boothId) => {
  const i = way.nodes.indexOf(boothId);
  const a = coords.get(way.nodes[Math.max(0, i - 1)]), b = coords.get(way.nodes[Math.min(way.nodes.length - 1, i + 1)]);
  if (!a || !b || a === b) return null;
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon));
  return Math.round((((Math.atan2(y, x) * 180) / Math.PI) + 360) % 180);
};

const rows = [];
const skipped = { motorway: 0, noRef: 0 };
for (const b of booths) {
  const way = ways.find((w) => w.nodes?.includes(b.id));
  const ref = way ? refOf(way.tags) : null;
  if (!ref) { skipped.noRef++; continue; }
  if (!ref.startsWith("N-")) { skipped.motorway++; continue; }
  // English names only: the app translates them (dataNames in src/i18n). One with none is named by name-plazas.mjs.
  const name = [b.tags["name:en"], b.tags.name].find((n) => n && !/\p{Script=Arabic}/u.test(n)) ?? `${ref} toll plaza`;
  rows.push({ id: `osm-${b.id}`, name, road: ref, lat: b.lat, lng: b.lon, axisDeg: axisAt(way, b.id) });
}

// OSM maps each lane as its own booth: merge booths on the same road within 500 m into one plaza,
// otherwise one plaza with six lanes would be charged six times.
const MERGE_M = 500;
const metres = (a, b) => {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * k);
};
// "Chenab North Bound" and "Chenab South Bound" are two halves of one plaza on opposite carriageways.
const HALVES_M = 3000;
const baseName = (n) => n.replace(/\s*\b(north|south|east|west)\s*bound\b.*$/i, "").trim().toLowerCase();
const named = (n) => !/toll plaza$/i.test(n) || !n.includes("-");
const plazas = [];
for (const r of rows) {
  const near = plazas.find((p) => p.road === r.road &&
    (metres(p, r) < MERGE_M || (named(r.name) && baseName(p.name) === baseName(r.name) && metres(p, r) < HALVES_M)));
  if (!near) { plazas.push({ ...r, n: 1 }); continue; }
  near.lat = (near.lat * near.n + r.lat) / (near.n + 1); // centre of the lanes
  near.lng = (near.lng * near.n + r.lng) / (near.n + 1);
  near.n++;
  if (!named(near.name) && named(r.name)) near.name = r.name; // prefer a real name over "N-5 toll plaza"
}
for (const p of plazas) p.name = p.name.replace(/\s*\b(north|south|east|west)\s*bound\b.*$/i, "").trim() || p.name;
console.log(`booth nodes ${rows.length} merged into ${plazas.length} plazas`);
rows.length = 0;
rows.push(...plazas.map(({ n, ...p }) => (void n, p)));

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const today = new Date().toISOString().slice(0, 10);
const sql = [
  `-- Generated ${today} by scripts/sync-osm-plazas.mjs from OpenStreetMap (© OpenStreetMap contributors, ODbL).`,
  `-- ${rows.length} national highway plazas. Fares are the standard barrier rate: estimates (verified_on null) until checked.`,
  `-- Review, then run in the Supabase SQL editor.`,
  "insert into toll_plazas (id, name, road, lat, lng, heading_deg, axis_deg, car_fare, wagon_fare, verified_on, source_url, active) values",
  rows.map((r) =>
    `  (${q(r.id)}, ${q(r.name)}, ${q(r.road)}, ${r.lat}, ${r.lng}, null, ${r.axisDeg ?? "null"}, ${CAR_FARE}, ${WAGON_FARE ?? "null"}, null, ${q(`https://www.openstreetmap.org/node/${r.id.slice(4)}`)}, true)`,
  ).join(",\n"),
  // Phulgran (Murree Expressway) has its own rate; keep in step with PLAZA_FARES in src/lib/refdata.ts.
  "on conflict (id) do update set name = excluded.name, road = excluded.road, lat = excluded.lat, lng = excluded.lng, axis_deg = excluded.axis_deg;",
  "update toll_plazas set car_fare = 300, wagon_fare = 300, verified_on = '2026-07-10', source_url = 'https://www.geo.tv/latest/677462-fact-check-no-new-tax-imposed-on-entry-to-murree' where id = 'osm-2420346778';",
].join("\n");

await writeFile(new URL("../supabase/plazas.sql", import.meta.url), sql + "\n");
await writeFile(new URL("../src/lib/plazas.seed.json", import.meta.url), JSON.stringify(rows, null, 1) + "\n");
console.log(`booths ${booths.length} | national highway plazas ${rows.length} | motorway/other skipped ${skipped.motorway} | no road ref ${skipped.noRef}`);
console.log("wrote supabase/plazas.sql and src/lib/plazas.seed.json");
