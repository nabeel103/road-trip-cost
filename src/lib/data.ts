// Domain types and fixed catalogue (vehicles, trip styles). Pure: no I/O.
// Places come only from the place search (Google); changing figures (fuel prices, tolls) from refdata.ts.

export type VehicleClass = "car" | "wagon";
export type FuelType = "petrol" | "diesel" | "hioctane" | "cng" | "electric";
export const FUELS: FuelType[] = ["petrol", "diesel", "hioctane", "cng", "electric"];
// What a fuel is sold by. "Fuel average" is km per this unit, and a fuel price is for one of it.
export type FuelUnit = "L" | "kg" | "kWh";
export const unitOf = (f: FuelType): FuelUnit => (f === "cng" ? "kg" : f === "electric" ? "kWh" : "L");
// We hold prices only for the fuels OGRA sets. The others differ by station, so the traveller enters what they pay.
// Elsewhere petrol and diesel start from the country's average, where worldFuel.ts has one.
export const isPumpFuel = (f: FuelType) => f === "petrol" || f === "diesel";
export const holdsFuelPrice = (country: string, f: FuelType) => hasLocalData(country) && isPumpFuel(f);
export const ELECTRIC_AVERAGE = 6; // km per kWh, a usual electric car: where the average starts when electric is picked

// Any point the user picks in the place search. cc: ISO country code, when the place search gave one.
// id: Google's place id, to ask for its name in another language; a pin put on the map has none.
export type Place = { name: string; lat: number; lng: number; cc?: string; id?: string };
// A box the user hasn't filled yet. The trip starts with From and To empty.
export const NO_PLACE: Place = { name: "", lat: 0, lng: 0 };
export const hasPlace = (p: Place) => p.name !== "";

// Countries the app has its own figures for: fuel prices, toll plazas and motorway fares, hotel and food levels,
// hire rates. Everywhere else tolls come from Google Routes, and the traveller types fuel, hotel and food prices.
// ponytail: one country, so the Pakistan figures below stay plain constants; make them per-country profiles
// (and add a country column to fuel_prices) when a second country gets data.
export const HOME_COUNTRY = "PK";
export const hasLocalData = (cc: string) => cc === HOME_COUNTRY;

export type Point = Pick<Place, "lat" | "lng">;

export const kmBetween = (a: Point, b: Point) => {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, (a.lng - b.lng) * k) * 111.32;
};

// Hills, from real elevation (src/lib/elevation.ts asks Google). A place is in the hills when it is high AND the
// land around it rises and falls: Murree and Swat are; Islamabad (low), Denver and Mexico City (flat plateaus) aren't.
// ponytail: two thresholds tuned on Pakistan's hill towns; revisit if a region's hill stations misjudge.
export const HILL = {
  minElevationM: 900, // the place itself
  minReliefM: 300, // highest minus lowest point within RING_KM around it
  ringKm: 5,
  gradeMPerKm: 20, // a stretch of road climbing or dropping this much (2%) counts as hill driving
};
export const isHillAt = (elevationM: number, reliefM: number) => elevationM >= HILL.minElevationM && reliefM >= HILL.minReliefM;

// The share of a road in the hills, from elevations sampled at equal spacing along it: the stretches that climb or drop.
export function hillShareOf(elevations: number[], km: number): number {
  if (elevations.length < 2 || km <= 0) return 0;
  const stepKm = km / (elevations.length - 1);
  let hilly = 0;
  for (let i = 1; i < elevations.length; i++) if (Math.abs(elevations[i] - elevations[i - 1]) / stepKm >= HILL.gradeMPerKm) hilly++;
  return hilly / (elevations.length - 1);
}

// The climate of the background road scene, from the latitude. Its mountains and cities come from the road (roadLand).
export type Scenery = "cold" | "tropical" | "temperate";
export const sceneryOf = (p: Point): Scenery =>
  Math.abs(p.lat) >= 58 ? "cold" : Math.abs(p.lat) < 20 ? "tropical" : "temperate";

// Each country's currency (ISO 4217), for showing money. A country not listed shows plain numbers.
const CURRENCIES: Record<string, string[]> = {
  EUR: "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK".split(" "),
  USD: "US EC SV PA TL PR GU VI BQ FM".split(" "),
  XOF: "SN CI BJ BF ML NE TG GW".split(" "),
  XAF: "CM GA CG TD CF GQ".split(" "),
  CHF: ["CH", "LI"],
};
const SINGLE = "AG:XCD BB:BBD CK:NZD CV:CVE FO:DKK GD:XCD GG:GBP GY:GYD KM:KMF KN:XCD KY:KYD LC:XCD NC:XPF NR:AUD PF:XPF PS:ILS SB:SBD SC:SCR SH:SHP SR:SRD SS:SSP ST:STN SX:XCG TO:TOP VC:XCD VU:VUV WS:WST ZW:ZWG AE:AED AF:AFN AL:ALL AM:AMD AO:AOA AR:ARS AU:AUD AZ:AZN BA:BAM BD:BDT BH:BHD BN:BND BO:BOB BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CD:CDF CL:CLP CN:CNY CO:COP CR:CRC CU:CUP CZ:CZK DJ:DJF DK:DKK DO:DOP DZ:DZD EG:EGP ET:ETB FJ:FJD GB:GBP GE:GEL GH:GHS GM:GMD GN:GNF GT:GTQ HK:HKD HN:HNL HT:HTG HU:HUF ID:IDR IL:ILS IN:INR IQ:IQD IR:IRR IS:ISK JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KR:KRW KW:KWD KZ:KZT LA:LAK LB:LBP LK:LKR LR:LRD LS:LSL LY:LYD MA:MAD MD:MDL MG:MGA MK:MKD MM:MMK MN:MNT MO:MOP MR:MRU MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NG:NGN NI:NIO NO:NOK NP:NPR NZ:NZD OM:OMR PE:PEN PG:PGK PH:PHP PK:PKR PL:PLN PY:PYG QA:QAR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SD:SDG SE:SEK SG:SGD SL:SLE SO:SOS SY:SYP SZ:SZL TH:THB TJ:TJS TM:TMT TN:TND TR:TRY TT:TTD TW:TWD TZ:TZS UA:UAH UG:UGX UY:UYU UZ:UZS VE:VES VN:VND YE:YER ZA:ZAR ZM:ZMW";
const CURRENCY_OF: Record<string, string> = Object.fromEntries([
  ...SINGLE.split(" ").map((p) => p.split(":")),
  ...Object.entries(CURRENCIES).flatMap(([cur, ccs]) => ccs.map((cc) => [cc, cur])),
]);
export const currencyOf = (cc: string): string | null => CURRENCY_OF[cc] ?? null;

export type VehicleId = "small" | "sedan" | "suv" | "van" | "other";
export type Vehicle = { id: VehicleId; mileage: number; fuel: FuelType; tollClass: VehicleClass };

export type FuelPrice = { fuel: FuelType; price: number; effectiveFrom: string; source: string; sourceUrl: string;
  average?: true; // a country average from abroad: an estimate, and effectiveFrom is the day it was checked
};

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

// Exact models within a type: the lower end of the highway range listed for each on pakwheels.com (fuel-average
// pages and owner reviews, Dec 2026), since these are road trips with a loaded car. Estimates: the traveller can
// change them. Names are display text (src/i18n).
export type ModelId = "alto" | "cultus" | "wagonr" | "swift" | "corolla" | "yaris" | "city" | "civic"
  | "fortuner" | "hilux" | "prado" | "sportage" | "tucson" | "h6" | "cross" | "hiace" | "karvaan" | "every" | "bolan";
export type Model = { id: ModelId; vehicle: VehicleId; mileage: number; fuel: FuelType };
const model = (vehicle: VehicleId, id: ModelId, mileage: number, fuel: FuelType = "petrol"): Model => ({ id, vehicle, mileage, fuel });
export const MODELS: Model[] = [
  model("small", "alto", 20), model("small", "cultus", 17), model("small", "wagonr", 16), model("small", "swift", 15),
  model("sedan", "corolla", 13), model("sedan", "yaris", 15), model("sedan", "city", 16), model("sedan", "civic", 14),
  model("suv", "fortuner", 11, "diesel"), model("suv", "hilux", 11, "diesel"), model("suv", "prado", 12, "diesel"),
  model("suv", "sportage", 12), model("suv", "tucson", 14), model("suv", "h6", 15), model("suv", "cross", 18),
  model("van", "hiace", 10, "diesel"), model("van", "karvaan", 12), model("van", "every", 14), model("van", "bolan", 13),
];
export const modelOf = (t: { vehicle: string; model: string | null }) => MODELS.find((m) => m.vehicle === t.vehicle && m.id === t.model);

// Every allowed answer. Server validation (input.ts), counters, sliders and tips all read these.
export const LIMITS = {
  travellers: { min: 1, max: 20 },
  nights: { min: 0, max: 30 },
  rooms: { min: 1, max: 20 },
  stops: { max: 3 },
  mileage: { min: 3, max: 60, step: 0.5 }, // km per litre (or kg, kWh: unitOf)
  mileageSlider: { max: 40 }, // cars; the traveller's own vehicle can go to mileage.max
  vehicleName: { max: 40 },
  // Money limits are wide because they hold any currency (a few dollars to millions of rupiah).
  roomRate: { min: 1, max: 100_000_000 }, // per room per night; a share link may carry any of this
  roomRateSlider: { min: 2000, max: 50_000, step: 500 }, // rupees: the typical Pakistan range the slider shows
  food: { min: 1, max: 10_000_000 }, // per person per day
  fuelPrice: { min: 0.01, max: 1_000_000 }, // per litre (or kg, kWh)
  octane: { min: 0.5, max: 500 }, // litres of hi-octane put in besides petrol
  extra: { min: 0, max: 1_000_000_000, step: 1 },
} as const;

export const STYLES = {
  eco: { foodPerPersonDay: 1200, roomPerNight: 5000 },
  std: { foodPerPersonDay: 2000, roomPerNight: 9000 },
  cmf: { foodPerPersonDay: 3500, roomPerNight: 16000 },
} as const;
export type StyleId = keyof typeof STYLES;
// Where they sleep: a hotel, or for free with family, friends or in their own place.
export type Stay = "hotel" | "own";
// How they eat. A StyleId: that level of restaurant. home: cooked or packed themselves. none: no food cost to count.
export type Meals = StyleId | "home" | "none";
export const HOME_FOOD_PER_DAY = 600; // rupees a person a day for groceries, estimate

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
// OGRA can revise fuel prices every working day (3 days covers a weekend); a price older than this gets a "may be out of date" warning on the result.
export const FUEL_STALE_DAYS = 3;
export const daysSince = (iso: string, now = new Date()) => Math.floor((now.getTime() - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000);

// Quick picks on the questions screen (labels in src/i18n).
export const QUICK_TRAVELLERS = [2, 4, 6, 10];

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

