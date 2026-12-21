// Names the toll plazas OpenStreetMap has no name for ("N-5 toll plaza") by the nearest village and its tehsil's
// town ("Near Gopi Rai, Kamoke"), in
// src/lib/plazas.seed.json and supabase/plazas.sql. Run after sync-osm-plazas.mjs: node scripts/name-plazas.mjs
// Uses OpenStreetMap's Nominatim, at most one request a second (its usage policy).
import { readFile, writeFile } from "node:fs/promises";

const SEED = "src/lib/plazas.seed.json", SQL = "supabase/plazas.sql";
const plazas = JSON.parse(await readFile(SEED, "utf8"));
let sql = await readFile(SQL, "utf8");

for (const p of plazas.filter((x) => x.name === `${x.road} toll plaza`)) {
  const q = new URLSearchParams({ lat: p.lat, lon: p.lng, zoom: "13", format: "jsonv2", "accept-language": "en" });
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`, { headers: { "User-Agent": "toll-plaza-namer/1.0" } });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const a = (await res.json()).address ?? {};
  // The village says where exactly, the tehsil's town is the name travellers know. Numbered villages say nothing.
  const clean = (n) => n?.replace(/ (Tehsil|Taluka|District|Division)$/, "");
  const usable = (n) => n && /^[A-Za-z' -]+$/.test(n);
  const town = [...new Set([a.city ?? a.town ?? a.village, a.municipality ?? a.subdistrict ?? a.county].map(clean).filter(usable))].join(", ");
  console.log(p.id, p.road, town || "no town found");
  if (town) {
    const name = `Near ${town}`;
    sql = sql.replace(`('${p.id}', '${p.name}'`, `('${p.id}', '${name.replaceAll("'", "''")}'`);
    p.name = name;
  }
  await new Promise((r) => setTimeout(r, 1100));
}
await writeFile(SEED, JSON.stringify(plazas, null, 1) + "\n");
await writeFile(SQL, sql);
