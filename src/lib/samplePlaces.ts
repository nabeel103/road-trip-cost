// TEST DATA: a few places so the site can be tried with `npm run dev` before there is a Google key.
// Used only in development and only without GOOGLE_MAPS_API_KEY (see places.ts); the site itself has no place list.
// To remove: delete this file and the lines in places.ts that use it.
import type { Place } from "./data.ts";
import type { Suggestion } from "./places.ts";

export const samplesOn = () => process.env.NODE_ENV === "development" && !process.env.GOOGLE_MAPS_API_KEY;

// English name, Urdu name, lat, lng, country
const SAMPLES: [string, string, number, number, string][] = [
  ["Lahore", "لاہور", 31.5204, 74.3587, "PK"],
  ["Islamabad", "اسلام آباد", 33.6844, 73.0479, "PK"],
  ["Rawalpindi", "راولپنڈی", 33.5651, 73.0169, "PK"],
  ["Karachi", "کراچی", 24.8607, 67.0011, "PK"],
  ["Hyderabad", "حیدرآباد", 25.396, 68.3578, "PK"],
  ["Multan", "ملتان", 30.1575, 71.5249, "PK"],
  ["Faisalabad", "فیصل آباد", 31.4504, 73.135, "PK"],
  ["Gujranwala", "گوجرانوالہ", 32.1877, 74.1945, "PK"],
  ["Peshawar", "پشاور", 34.0151, 71.5249, "PK"],
  ["Murree", "مری", 33.907, 73.3943, "PK"],
  ["Naran", "ناران", 34.9093, 73.6507, "PK"],
  ["Hunza", "ہنزہ", 36.3167, 74.65, "PK"],
  ["Skardu", "سکردو", 35.2971, 75.6333, "PK"],
  ["Swat", "سوات", 34.7717, 72.3602, "PK"],
  // Outside Pakistan: the traveller types the prices, in another currency.
  ["Dubai", "دبئی", 25.2048, 55.2708, "AE"],
  ["Abu Dhabi", "ابوظہبی", 24.4539, 54.3773, "AE"],
  ["London", "لندن", 51.5074, -0.1278, "GB"],
  ["Manchester", "مانچسٹر", 53.4808, -2.2426, "GB"],
];

const nameIn = (s: (typeof SAMPLES)[number], lang: string) => (lang === "ur" ? s[1] : s[0]);

export const searchSamples = (q: string, lang: string): Suggestion[] =>
  SAMPLES.filter((s) => s[0].toLowerCase().includes(q.toLowerCase()) || s[1].includes(q))
    .slice(0, 6)
    .map((s) => ({ id: `sample:${s[0].replace(" ", "-")}`, main: nameIn(s, lang), secondary: lang === "ur" ? "ٹیسٹ کے لیے نمونہ" : "Sample place for testing" }));

export function samplePlace(id: string, lang: string): Place | null {
  const s = SAMPLES.find((x) => id === `sample:${x[0].replace(" ", "-")}`);
  return s ? { name: nameIn(s, lang), lat: s[2], lng: s[3], cc: s[4], id } : null;
}
