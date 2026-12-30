// Validates untrusted trip input (request body or share-link query) at the trust boundary.
// Errors are keys, not text: the browser shows them in the visitor's language (src/i18n).
import { VEHICLES, FUELS, modelOf, isPumpFuel, STYLES, LIMITS, HOME_COUNTRY, NO_PLACE, hasLocalData, kmBetween, type FuelType, type Meals, type Place, type Stay, type StyleId } from "./data.ts";

export type TripInput = {
  country: string; // ISO code of the start: its currency, and whether the app has its own prices (hasLocalData)
  from: Place;
  to: Place;
  stops: Place[];
  trip: "return" | "oneway";
  vehicle: string;
  model: string | null; // a MODELS id; for vehicle "other", the name the traveller gave it; null = not said
  fuel: FuelType; // defaults to the vehicle's usual fuel
  mileage: number; // km per litre (or per kg or kWh: unitOf)
  travellers: number;
  nights: number;
  rooms: number | null; // hotel rooms; null = suggested from travellers
  stay: Stay;
  style: StyleId; // the hotel, and the food too unless meals says otherwise
  meals: Meals | null; // null = the same level as the hotel
  roomRate: number | null; // per room per night; null = the style's typical rate (needed outside HOME_COUNTRY)
  food: number | null; // per person per day; null = the style's typical amount (needed outside HOME_COUNTRY)
  fuelPrice: number | null; // per unit of the fuel; null = the latest price we hold (needed where we hold none)
  octane: number; // litres of hi-octane for the whole trip, the rest being petrol; 0 = none. Only with fuel "petrol"
  octanePrice: number | null; // per litre; needed when octane is given, as OGRA sets none
  extra: number; // other costs the user adds
  rental: boolean; // a rental car instead of their own
  rent: number | null; // what it costs a day, without fuel; required with rental
  month: number | null; // 1–12, when they travel: hill hotel season and pass closures; null = not said
};

// The answers a first visit starts with: From and To empty (the traveller picks them), every question filled in.
export const DEFAULT_TRIP: TripInput = {
  country: HOME_COUNTRY, food: null, fuelPrice: null, octane: 0, octanePrice: null, from: NO_PLACE, to: NO_PLACE, stops: [], trip: "return", vehicle: "sedan", model: null, fuel: "petrol",
  mileage: 12, travellers: 4, nights: 2, rooms: null, stay: "hotel", style: "std", meals: null, roomRate: null, extra: 0, rental: false, rent: null, month: null,
};

export type InputError =
  | "from" | "to" | "samePlace" | "stops" | "trip" | "vehicle" | "fuel" | "mileage"
  | "travellers" | "nights" | "rooms" | "roomsOverTravellers" | "stay" | "meals" | "style" | "roomRate" | "extra" | "rental" | "rent" | "month"
  | "country" | "food" | "fuelPriceIn" | "octane";
// Everything the API routes (and the browser, for "network") can report.
export type ErrorKey = InputError | "tooMany" | "badRequest" | "routing" | "noRoute" | "fuelPrice" | "badLink" | "placeNotFound" | "placesDown" | "unknown" | "network";

const MAX_NAME = 100;
const cleanText = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
const SAME_PLACE_KM = 1;
export const samePlace = (a: Place, b: Place) => kmBetween(a, b) < SAME_PLACE_KM;

const int = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const blank = (v: unknown) => v == null || v === "";

const onEarth = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const COUNTRY = /^[A-Z]{2}$/;
const money = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null;
};

export const PLACE_ID = /^[A-Za-z0-9_:-]{1,300}$/;
// A place is { name, lat, lng, id? } or a share-link string "lat,lng,name" or "lat,lng,id:…,name".
export function parsePlace(v: unknown): Place | null {
  if (typeof v === "string") {
    const m = v.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(?:id:([^,]+),)?(.+)$/);
    return m ? parsePlace({ lat: m[1], lng: m[2], id: m[3], name: m[4] }) : null;
  }
  if (!v || typeof v !== "object") return null;
  const { name, lat, lng, id } = v as Record<string, unknown>;
  const la = Number(lat), ln = Number(lng);
  const clean = typeof name === "string" ? cleanText(name, MAX_NAME) : "";
  if (!clean || !Number.isFinite(la) || !Number.isFinite(ln) || !onEarth(la, ln)) return null;
  return { name: clean, lat: Math.round(la * 1e5) / 1e5, lng: Math.round(ln * 1e5) / 1e5, ...(typeof id === "string" && PLACE_ID.test(id) && { id }) };
}

export function parseTripInput(raw: Record<string, unknown>): { ok: true; input: TripInput } | { ok: false; errors: InputError[] } {
  const errors: InputError[] = [];
  const L = LIMITS;

  const from = parsePlace(raw.from);
  const to = parsePlace(raw.to);
  if (!from) errors.push("from");
  if (!to) errors.push("to");
  if (from && to && samePlace(from, to)) errors.push("samePlace");

  const stopsRaw = Array.isArray(raw.stops) ? raw.stops : blank(raw.stops) ? [] : [raw.stops];
  const stops = stopsRaw.map(parsePlace);
  if (stops.length > L.stops.max || stops.some((s) => !s)) errors.push("stops");

  const trip = raw.trip === "oneway" ? "oneway" : raw.trip === "return" || blank(raw.trip) ? "return" : null;
  if (!trip) errors.push("trip");

  const vehicle = VEHICLES.find((v) => v.id === raw.vehicle);
  if (!vehicle) errors.push("vehicle");

  // A model we don't list (an older or edited link) is dropped: the average and fuel in the link still hold.
  const named = typeof raw.model === "string" ? cleanText(raw.model, L.vehicleName.max) : "";
  const model = named && vehicle && (vehicle.id === "other" || modelOf({ vehicle: vehicle.id, model: named })) ? named : null;

  const fuel = blank(raw.fuel) ? vehicle?.fuel : FUELS.find((f) => f === raw.fuel);
  if (vehicle && !fuel) errors.push("fuel");

  const mileageNum = blank(raw.mileage) ? vehicle?.mileage : Number(raw.mileage);
  const mileage = typeof mileageNum === "number" && mileageNum >= L.mileage.min && mileageNum <= L.mileage.max ? mileageNum : null;
  if (vehicle && mileage == null) errors.push("mileage");

  const travellers = int(raw.travellers, L.travellers.min, L.travellers.max);
  if (travellers == null) errors.push("travellers");
  const nights = int(raw.nights, L.nights.min, L.nights.max);
  if (nights == null) errors.push("nights");

  const rooms = blank(raw.rooms) ? null : int(raw.rooms, L.rooms.min, L.rooms.max);
  if (!blank(raw.rooms) && rooms == null) errors.push("rooms");
  if (rooms != null && travellers != null && rooms > travellers) errors.push("roomsOverTravellers");

  const style = typeof raw.style === "string" && Object.hasOwn(STYLES, raw.style) ? (raw.style as StyleId) : null;
  if (!style) errors.push("style");
  const stay = blank(raw.stay) || raw.stay === "hotel" ? "hotel" : raw.stay === "own" ? "own" : null;
  if (!stay) errors.push("stay");
  // "family" is what links from before "none" call it.
  const meals = blank(raw.meals) ? null : raw.meals === "family" ? "none" : typeof raw.meals === "string" && (Object.hasOwn(STYLES, raw.meals) || raw.meals === "home" || raw.meals === "none") ? (raw.meals as Meals) : undefined;
  if (meals === undefined) errors.push("meals");

  // Older links have no country: taken as Pakistan here; the browser looks the start up first (checkPlaces).
  const country = blank(raw.country) ? HOME_COUNTRY : typeof raw.country === "string" && COUNTRY.test(raw.country) ? raw.country : null;
  if (!country) errors.push("country");
  const local = country != null && hasLocalData(country);

  // Without our own figures for the country, the traveller's hotel and food prices are required. So is a fuel price for
  // anything but petrol and diesel; whether we have those two for the country only planTrip knows (MissingFuelPriceError).
  const roomRate = blank(raw.roomRate) ? null : money(raw.roomRate, L.roomRate.min, L.roomRate.max);
  if ((!blank(raw.roomRate) && roomRate == null) || (country && !local && roomRate == null && nights && stay === "hotel")) errors.push("roomRate");
  const food = blank(raw.food) ? null : money(raw.food, L.food.min, L.food.max);
  if ((!blank(raw.food) && food == null) || (country && !local && food == null && meals !== "none")) errors.push("food");
  const fuelPrice = blank(raw.fuelPrice) ? null : money(raw.fuelPrice, L.fuelPrice.min, L.fuelPrice.max);
  if ((!blank(raw.fuelPrice) && fuelPrice == null) || (fuel && !isPumpFuel(fuel) && fuelPrice == null)) errors.push("fuelPriceIn");

  // Hi-octane goes in with petrol only: with another fuel it is dropped.
  const mixed = fuel === "petrol" && !blank(raw.octane) && Number(raw.octane) !== 0;
  const octane = mixed ? money(raw.octane, L.octane.min, L.octane.max) : 0;
  if (octane == null) errors.push("octane");
  const octanePrice = mixed ? money(blank(raw.octanePrice) ? NaN : raw.octanePrice, L.fuelPrice.min, L.fuelPrice.max) : null;
  if (mixed && octanePrice == null) errors.push("fuelPriceIn");

  const extra = blank(raw.extra) ? 0 : money(raw.extra, L.extra.min, L.extra.max);
  if (extra == null) errors.push("extra");

  // "hire" is what links from before call it (a car with driver at our rate): they carry no rent, so it is asked for.
  const wants = blank(raw.rental) ? raw.hire : raw.rental;
  const rental = blank(wants) || wants === false || wants === "0" ? false : wants === true || wants === "1" ? true : null;
  if (rental == null) errors.push("rental");
  const rent = rental && !blank(raw.rent) ? money(raw.rent, L.rent.min, L.rent.max) : null;
  if (rental && rent == null) errors.push("rent");
  const month = blank(raw.month) ? null : int(raw.month, 1, 12);
  if (!blank(raw.month) && month == null) errors.push("month");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    input: {
      country: country!, food, fuelPrice, octane: octane!, octanePrice, from: from!, to: to!, stops: stops as Place[], trip: trip!, vehicle: vehicle!.id, model, fuel: fuel!, mileage: mileage!,
      travellers: travellers!, nights: nights!, rooms, stay: stay!, style: style!, meals: meals ?? null, roomRate, extra: extra!, rental: rental!, rent, month,
    },
  };
}

// The share link carries the whole trip; opening it recomputes everything.
const placeParam = (p: Place) => `${p.lat},${p.lng},${p.id ? `id:${p.id},` : ""}${p.name}`;

export function toQuery(i: TripInput): string {
  const q = new URLSearchParams({ from: placeParam(i.from), to: placeParam(i.to) });
  for (const s of i.stops) q.append("stop", placeParam(s));
  q.set("trip", i.trip);
  q.set("vehicle", i.vehicle);
  if (i.model) q.set("model", i.model);
  q.set("fuel", i.fuel);
  q.set("mileage", String(i.mileage));
  q.set("travellers", String(i.travellers));
  q.set("nights", String(i.nights));
  q.set("style", i.style);
  if (i.stay === "own") q.set("stay", i.stay);
  if (i.meals) q.set("meals", i.meals);
  if (i.rooms != null) q.set("rooms", String(i.rooms));
  if (i.roomRate != null) q.set("roomRate", String(i.roomRate));
  if (i.food != null) q.set("food", String(i.food));
  if (i.fuelPrice != null) q.set("fuelPrice", String(i.fuelPrice));
  if (i.octane) { q.set("octane", String(i.octane)); q.set("octanePrice", String(i.octanePrice)); }
  q.set("country", i.country);
  if (i.extra) q.set("extra", String(i.extra));
  if (i.rental) { q.set("rental", "1"); if (i.rent != null) q.set("rent", String(i.rent)); }
  if (i.month != null) q.set("month", String(i.month));
  return q.toString();
}

export function fromQuery(q: URLSearchParams): Record<string, unknown> {
  const raw: Record<string, unknown> = Object.fromEntries(q);
  // Each stop is its own stop=lat,lng,name.
  raw.stops = q.getAll("stop");
  return raw;
}
