// Domain types and fixed catalogue (cities, vehicles, trip styles). Pure: no I/O.
// Changing figures (fuel prices, tolls) are loaded by the adapter in refdata.ts.

export type VehicleClass = "car" | "wagon";
export type FuelType = "petrol" | "diesel";
export const FUELS: FuelType[] = ["petrol", "diesel"];

// Any point the user picks (Google place or a listed city). cc: ISO country code, when the place search gave one.
export type Place = { name: string; lat: number; lng: number; cc?: string };
export type City = Place & { id: string; hill?: boolean };

// Countries the app has its own figures for: fuel prices, toll plazas and motorway fares, hotel and food levels,
// hire rates. Everywhere else tolls come from Google Routes, and the traveller types fuel, hotel and food prices.
// ponytail: one country, so the Pakistan figures below stay plain constants; make them per-country profiles
// (and add a country column to fuel_prices) when a second country gets data.
export const HOME_COUNTRY = "PK";
export const hasLocalData = (cc: string) => cc === HOME_COUNTRY;

// Rough box around Pakistan, for the hill rules (they are Pakistan's northern areas).
const PK_BOUNDS = { minLat: 23.5, maxLat: 37.2, minLng: 60.8, maxLng: 77.9 };
const inPakistan = (p: Point) => p.lat >= PK_BOUNDS.minLat && p.lat <= PK_BOUNDS.maxLat && p.lng >= PK_BOUNDS.minLng && p.lng <= PK_BOUNDS.maxLng;
const HILL_RADIUS_KM = 30;
const NORTHERN_AREAS_LAT = 34.5; // north of this (Swat, Naran, Gilgit-Baltistan…) is mountain driving

export type Point = Pick<Place, "lat" | "lng">;

export const kmBetween = (a: Point, b: Point) => {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, (a.lng - b.lng) * k) * 111.32;
};

// ponytail: proximity to listed hill towns + a latitude line; use an elevation API if this misjudges places.
export const isHill = (p: Point) =>
  inPakistan(p) && (p.lat >= NORTHERN_AREAS_LAT || CITIES.some((c) => c.hill && kmBetween(c, p) <= HILL_RADIUS_KM));

// The look of the background road scene, from where a place is.
export type Scenery = "mountain" | "cold" | "desert" | "tropical" | "temperate";
// [minLat, maxLat, minLng, maxLng]: Sahara, Arabia, Iranian plateau, Thar, US south-west, inner Australia, Atacama.
const DESERTS = [[16, 31, -17, 33], [15, 32, 34, 60], [27, 35, 52, 62], [24, 29.5, 68.5, 73.5], [31, 37.5, -116.5, -108], [-32, -19, 116, 145], [-27, -18, -71, -68]];
// ponytail: rough boxes and latitude lines; use land-cover or elevation data if it misjudges places.
export const sceneryOf = (p: Point): Scenery =>
  isHill(p) ? "mountain"
  : Math.abs(p.lat) >= 58 ? "cold"
  : DESERTS.some(([a, b, c, d]) => p.lat >= a && p.lat <= b && p.lng >= c && p.lng <= d) ? "desert"
  : Math.abs(p.lat) < 20 ? "tropical"
  : "temperate";

export const cityPlace = (id: string): Place | undefined => {
  const c = CITIES.find((x) => x.id === id);
  return c && { name: c.name, lat: c.lat, lng: c.lng };
};

// Each country's currency (ISO 4217), for showing money. A country not listed shows plain numbers.
const CURRENCIES: Record<string, string[]> = {
  EUR: "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK".split(" "),
  USD: "US EC SV PA TL PR GU VI".split(" "),
  XOF: "SN CI BJ BF ML NE TG GW".split(" "),
  XAF: "CM GA CG TD CF GQ".split(" "),
  CHF: ["CH", "LI"],
};
const SINGLE = "AE:AED AF:AFN AL:ALL AM:AMD AO:AOA AR:ARS AU:AUD AZ:AZN BA:BAM BD:BDT BH:BHD BN:BND BO:BOB BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CD:CDF CL:CLP CN:CNY CO:COP CR:CRC CU:CUP CZ:CZK DJ:DJF DK:DKK DO:DOP DZ:DZD EG:EGP ET:ETB FJ:FJD GB:GBP GE:GEL GH:GHS GM:GMD GN:GNF GT:GTQ HK:HKD HN:HNL HT:HTG HU:HUF ID:IDR IL:ILS IN:INR IQ:IQD IR:IRR IS:ISK JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KR:KRW KW:KWD KZ:KZT LA:LAK LB:LBP LK:LKR LR:LRD LS:LSL LY:LYD MA:MAD MD:MDL MG:MGA MK:MKD MM:MMK MN:MNT MO:MOP MR:MRU MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NG:NGN NI:NIO NO:NOK NP:NPR NZ:NZD OM:OMR PE:PEN PG:PGK PH:PHP PK:PKR PL:PLN PY:PYG QA:QAR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SD:SDG SE:SEK SG:SGD SL:SLE SO:SOS SY:SYP SZ:SZL TH:THB TJ:TJS TM:TMT TN:TND TR:TRY TT:TTD TW:TWD TZ:TZS UA:UAH UG:UGX UY:UYU UZ:UZS VE:VES VN:VND YE:YER ZA:ZAR ZM:ZMW";
const CURRENCY_OF: Record<string, string> = Object.fromEntries([
  ...SINGLE.split(" ").map((p) => p.split(":")),
  ...Object.entries(CURRENCIES).flatMap(([cur, ccs]) => ccs.map((cc) => [cc, cur])),
]);
export const currencyOf = (cc: string): string | null => CURRENCY_OF[cc] ?? null;

export type VehicleId = "small" | "sedan" | "suv" | "van" | "other";
export type Vehicle = { id: VehicleId; mileage: number; fuel: FuelType; tollClass: VehicleClass };

export type FuelPrice = { fuel: FuelType; price: number; effectiveFrom: string; source: string; sourceUrl: string };

// A motorway is a closed system: you pay by distance between entry and exit.
// MVP: fare = per-km rate (full fare ÷ length) × km driven on it, capped at the full fare.
export type TollRoad = {
  ref: string; // as it appears in route data, e.g. "M-2"
  name: string;
  lengthKm: number;
  fares: Partial<Record<VehicleClass, number>>; // full-length M-Tag fare
  verifiedOn: string | null;
  sourceUrl: string | null;
};

// A barrier plaza charges a fixed amount each time you pass (GT Road / N-5 style).
export type TollPlaza = {
  id: string;
  name: string;
  road: string;
  lat: number;
  lng: number;
  headingDeg: number | null; // null = charges both directions
  axisDeg: number | null; // direction the plaza's road runs, 0–180°; null = unknown (any heading counts)
  fares: Partial<Record<VehicleClass, number>>;
  verifiedOn: string | null;
  sourceUrl: string | null;
};

export type RefData = { fuel: FuelPrice[]; roads: TollRoad[]; plazas: TollPlaza[] };

// City centres; routing snaps them to the nearest road.
export const CITIES: City[] = [
  { id: "lahore", name: "Lahore", lat: 31.5204, lng: 74.3587 },
  { id: "islamabad", name: "Islamabad", lat: 33.6844, lng: 73.0479 },
  { id: "rawalpindi", name: "Rawalpindi", lat: 33.5651, lng: 73.0169 },
  { id: "karachi", name: "Karachi", lat: 24.8607, lng: 67.0011 },
  { id: "hyderabad", name: "Hyderabad", lat: 25.396, lng: 68.3578 },
  { id: "faisalabad", name: "Faisalabad", lat: 31.4504, lng: 73.135 },
  { id: "multan", name: "Multan", lat: 30.1575, lng: 71.5249 },
  { id: "peshawar", name: "Peshawar", lat: 34.0151, lng: 71.5249 },
  { id: "gujranwala", name: "Gujranwala", lat: 32.1877, lng: 74.1945 },
  { id: "sialkot", name: "Sialkot", lat: 32.4945, lng: 74.5229 },
  { id: "sargodha", name: "Sargodha", lat: 32.0836, lng: 72.6711 },
  { id: "bahawalpur", name: "Bahawalpur", lat: 29.3956, lng: 71.6836 },
  { id: "sukkur", name: "Sukkur", lat: 27.7052, lng: 68.8574 },
  { id: "quetta", name: "Quetta", lat: 30.1798, lng: 66.975 },
  { id: "abbottabad", name: "Abbottabad", lat: 34.1688, lng: 73.2215, hill: true },
  { id: "murree", name: "Murree", lat: 33.907, lng: 73.3943, hill: true },
  { id: "naran", name: "Naran", lat: 34.909, lng: 73.651, hill: true },
  { id: "swat", name: "Swat (Mingora)", lat: 34.7795, lng: 72.36, hill: true },
  { id: "chitral", name: "Chitral", lat: 35.8518, lng: 71.7864, hill: true },
  { id: "gilgit", name: "Gilgit", lat: 35.9208, lng: 74.308, hill: true },
  { id: "hunza", name: "Hunza (Karimabad)", lat: 36.3167, lng: 74.665, hill: true },
  { id: "skardu", name: "Skardu", lat: 35.2971, lng: 75.6333, hill: true },
];

// Names and examples are display text: they live in src/i18n, keyed by id.
export const VEHICLES: Vehicle[] = [
  { id: "small", mileage: 18, fuel: "petrol", tollClass: "car" },
  { id: "sedan", mileage: 12, fuel: "petrol", tollClass: "car" },
  // Common for the northern areas; diesel, and NHA charges jeeps the car rate.
  { id: "suv", mileage: 9, fuel: "diesel", tollClass: "car" },
  { id: "van", mileage: 9, fuel: "petrol", tollClass: "wagon" },
  // Anything not listed: the traveller sets fuel and average; tolls at the car rate (the commonest class).
  { id: "other", mileage: 12, fuel: "petrol", tollClass: "car" },
];

// Every allowed answer. Server validation (input.ts), counters, sliders and tips all read these.
export const LIMITS = {
  travellers: { min: 1, max: 20 },
  nights: { min: 0, max: 30 },
  rooms: { min: 1, max: 20 },
  stops: { max: 3 },
  mileage: { min: 3, max: 40, step: 0.5 }, // km per litre
  // Money limits are wide because they hold any currency (a few dollars to millions of rupiah).
  roomRate: { min: 1, max: 100_000_000 }, // per room per night; a share link may carry any of this
  roomRateSlider: { min: 2000, max: 50_000, step: 500 }, // rupees: the typical Pakistan range the slider shows
  food: { min: 1, max: 10_000_000 }, // per person per day
  fuelPrice: { min: 0.01, max: 1_000_000 }, // per litre
  extra: { min: 0, max: 1_000_000_000, step: 1 },
} as const;

export const STYLES = {
  eco: { foodPerPersonDay: 1200, roomPerNight: 5000 },
  std: { foodPerPersonDay: 2000, roomPerNight: 9000 },
  cmf: { foodPerPersonDay: 3500, roomPerNight: 16000 },
} as const;
export type StyleId = keyof typeof STYLES;

export const PARKING_PER_DAY = 300; // estimate

// Hired vehicle with driver: rupees a day, before fuel and tolls (the hirer pays those, the usual deal).
// Estimates from rent-a-car rates in Lahore and Islamabad, Dec 2026; northern-areas jeeps cost more.
export const HIRE_PER_DAY: Record<VehicleId, number> = { small: 6000, sedan: 9000, suv: 18000, van: 14000, other: 9000 };
export const DRIVER_PER_NIGHT = 2000; // the driver's food and stay on nights away, estimate

// Hill hotels charge more in the summer holidays. Applies to the style's typical rate on trips into the hills,
// never to a rate the traveller typed. Estimate.
export const HILL_PEAK_MONTHS = [6, 7, 8];
export const HILL_PEAK_FACTOR = 1.35;

// Mountain passes that close in winter: a route within PASS_RADIUS_KM of one gets a warning for the months it is
// usually shut. Opening dates move with the snow every year; these are typical months, so the warning says "usually".
export const SEASONAL_PASSES: { id: string; lat: number; lng: number; openMonths: number[] }[] = [
  { id: "babusar", lat: 35.1497, lng: 74.0478, openMonths: [6, 7, 8, 9, 10] },
  { id: "shandur", lat: 36.0761, lng: 72.5428, openMonths: [6, 7, 8, 9, 10] },
  { id: "deosai", lat: 35.0272, lng: 75.4386, openMonths: [7, 8, 9] },
  { id: "khunjerab", lat: 36.8497, lng: 75.4278, openMonths: [4, 5, 6, 7, 8, 9, 10, 11] },
];
export const PASS_RADIUS_KM = 8;
export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const PEOPLE_PER_ROOM = 3;
// The starting answer for rooms; families often share, so the traveller can change it.
export const suggestedRooms = (travellers: number) => Math.ceil(travellers / PEOPLE_PER_ROOM);
export const HILL_FUEL_FACTOR = 1.15; // estimate: climbing uses more fuel
// OGRA revises fuel prices often; a price older than this gets a "may be out of date" warning on the result.
export const FUEL_STALE_DAYS = 15;
export const daysSince = (iso: string, now = new Date()) => Math.floor((now.getTime() - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000);

// Quick picks on the questions screen (labels in src/i18n).
export const QUICK_TRAVELLERS = [2, 4, 6, 10];
export const QUICK_NIGHTS = [0, 2, 3, 7];

// One-tap trips on the planner, by city id.
export const POPULAR_TRIPS: { from: string; to: string; nights: number }[] = [
  { from: "lahore", to: "murree", nights: 2 },
  { from: "lahore", to: "islamabad", nights: 1 },
  { from: "islamabad", to: "naran", nights: 2 },
  { from: "islamabad", to: "swat", nights: 2 },
  { from: "karachi", to: "hyderabad", nights: 0 },
  { from: "lahore", to: "hunza", nights: 4 },
];

// Route pages (/en/trip/lahore-to-murree): any two listed cities. The popular trips are prerendered and in the sitemap.
export const routeSlug = (from: string, to: string) => `${from}-to-${to}`;
export function parseRouteSlug(slug: string): { from: string; to: string } | null {
  const [from, to, ...rest] = slug.split("-to-");
  const known = (id: string | undefined) => CITIES.some((c) => c.id === id);
  return !rest.length && from !== to && known(from) && known(to) ? { from, to: to! } : null;
}

// Destinations the intro headline rotates through, by city id.
export const INTRO_DESTINATIONS = ["murree", "naran", "hunza", "swat", "islamabad"];

// A point on each motorway (from scripts/find-motorway-vias.mjs). When the routing service offers no motorway
// for an A-to-B trip, one more route is asked for through the nearest of these, so "via M-2" is always a choice
// where it makes sense. Only used when the detour (straight line, via the point) is at most MOTORWAY_DETOUR × direct.
export const MOTORWAY_VIAS: { ref: string; lat: number; lng: number }[] = [
  { ref: "M-2", lat: 31.7477, lng: 74.0034 },
  { ref: "M-1", lat: 33.9335, lng: 72.5017 },
  { ref: "M-3", lat: 30.8399, lng: 72.5574 },
  { ref: "M-4", lat: 30.5623, lng: 72.0845 },
  { ref: "M-5", lat: 28.8516, lng: 70.5145 },
];
export const MOTORWAY_DETOUR = 1.3;

