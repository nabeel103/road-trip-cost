// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTrip, repriceTrip } from "./cost.ts";
import { computeTolls, groupTolls, motorwayDrives, plazaPasses, roadRefs, type LatLng, type TollResult } from "./tolls.ts";
import { DEFAULT_TRIP, fromQuery, parsePlace, parseTripInput, toQuery, type TripInput } from "./input.ts";
import { LAND_POINTS, roadLand, roadOf, roadsApart, closedPasses, fuelFactorFor, passesOn, pickedRoad, planTrip, reverseRoute, routeShape, shareQuery, navigateUrl, movedPlace, stopIndexFor, MissingFuelPriceError, type RouteData, type RouteOption } from "./trip.ts";
import { NoRouteError, RoutingError, bestMotorwayVia, getRoutes, googleToll, withHighwayOption, withMotorwayOption } from "./routing.ts";
import { exactFirst } from "./places.ts";
import { worldPrices } from "./worldFuel.ts";
import { currentPrice, newestPerFuel, todayInPakistan } from "./fuel.ts";
import { hillShare, roadRelief } from "./elevation.ts";
import { TOP_SPEED, drive } from "../components/drive.ts";
import { FLAT, LOOKS, LOOP, along, hourOf, landHeight, lightAt, terrain } from "../components/land.ts";
import { bodyOutline, lineAt, roofLine, shapeOf } from "../components/vehicleShapes.ts";
import plazaSeed from "./plazas.seed.json" with { type: "json" };
import { ur } from "../i18n/ur.ts";
import { readFileSync } from "node:fs";
import { withCurrency } from "../i18n/locales.ts";
import { incr, getJSON, setJSON } from "./store.ts";
import { decodePolyline, encodePolyline, resampleLine } from "./polyline.ts";
import { waysToSave } from "./savings.ts";
import { LIMITS, MODELS, VEHICLES, currencyOf, daysSince, hillShareOf, isHillAt, sceneryOf, type Place, type TollRoad, type TollPlaza, type FuelPrice, type RefData } from "./data.ts";

// Test places (the app itself has no city list: places come from the place search).
const PLACES: Record<string, Place> = {
  lahore: { name: "Lahore", lat: 31.5204, lng: 74.3587 },
  islamabad: { name: "Islamabad", lat: 33.6844, lng: 73.0479 },
  murree: { name: "Murree", lat: 33.907, lng: 73.3943 },
};
const P = (id: string) => PLACES[id];

const petrol: FuelPrice = { fuel: "petrol", price: 313, effectiveFrom: "2026-12-12", source: "OGRA", sourceUrl: "" };
const m2: TollRoad = { ref: "M-2", name: "M-2", lengthKm: 359, fares: { car: 1430, wagon: 2390 }, verifiedOn: "2026-07-06", sourceUrl: null };
const ref: RefData = { fuel: [petrol], roads: [m2], plazas: [] };
const base: TripInput = { country: "PK", from: P("lahore"), to: P("murree"), stops: [], trip: "return", vehicle: "sedan", model: null, fuel: "petrol", mileage: 12, travellers: 5, nights: 2, rooms: null, stay: "hotel", style: "std", meals: null, roomRate: null, food: null, fuelPrice: null, octane: 0, octanePrice: null, extra: 0, rental: false, rent: null, month: null };
const noTolls = (total = 0): TollResult => ({ items: [], total, missing: [], noFare: [], noRoadNames: false, unknown: false });
// A trip in Germany: no figures of our own there, so the traveller's prices are required.
const berlin = { name: "Berlin", lat: 52.52, lng: 13.405 }, munich = { name: "Munich", lat: 48.137, lng: 11.575 };
const abroad: TripInput = { ...base, country: "DE", from: berlin, to: munich, fuelPrice: 1.8, roomRate: 110, food: 40 };
const amounts = (lines: { category: string; amount: number }[]) => Object.fromEntries(lines.map((l) => [l.category, l.amount]));

test("cost: fuel, food, stay, parking, per person", () => {
  const r = computeTrip(base, { km: 880, fuel: petrol, fuelFactor: 1, tolls: noTolls(3160) });
  const by = amounts(r.lines);
  assert.equal(by.fuel, Math.round((880 / 12) * 313));
  assert.equal(by.toll, 3160);
  assert.equal(by.food, 5 * 3 * 2000);
  assert.equal(by.stay, 2 * 2 * 9000); // 5 people -> 2 rooms
  assert.equal(by.parking, 900);
  assert.equal(r.total, by.fuel + 3160 + 30000 + 36000 + 900);
  assert.equal(r.perPerson, Math.round(r.total / 5));
});

test("cost: staying with family has no hotel; food follows how they eat", () => {
  const by = (patch: Partial<TripInput>) => amounts(computeTrip({ ...base, ...patch }, { km: 880, fuel: petrol, fuelFactor: 1, tolls: noTolls() }).lines);
  assert.equal(by({ stay: "own" }).stay, 0);
  assert.equal(by({ stay: "own" }).food, 5 * 3 * 2000); // only the hotel goes
  assert.equal(by({ meals: "cmf" }).food, 5 * 3 * 3500);
  assert.equal(by({ meals: "cmf" }).stay, by({}).stay); // food no longer moves the hotel
  assert.equal(by({ meals: "home" }).food, 5 * 3 * 600);
  assert.equal(by({ meals: "none", nights: 6 }).food, 0);
  assert.equal(by({ meals: "none", food: 700 }).food, 5 * 3 * 700); // a typed budget wins
  // Links: both come back; older links without them mean a hotel.
  const back = (patch: Partial<TripInput>) => parseTripInput(fromQuery(new URLSearchParams(toQuery({ ...base, ...patch }))));
  const own = back({ stay: "own", meals: "none" });
  assert.ok(own.ok && own.input.stay === "own" && own.input.meals === "none");
  const old = back({});
  assert.ok(old.ok && old.input.stay === "hotel" && old.input.meals === null);
  assert.equal(parseTripInput({ ...fromQuery(new URLSearchParams(toQuery(base))), meals: "banquet" }).ok, false);
  assert.ok(back({ country: "TH", fuelPrice: 38, stay: "own", meals: "none" }).ok); // abroad: no food price needed either
  assert.equal(back({ country: "TH", fuelPrice: 38, stay: "own" }).ok, false);
  // Abroad: no hotel price needed when there is no hotel.
  assert.ok(back({ ...abroad, stay: "own", roomRate: null }).ok);
  assert.equal(back({ ...abroad, roomRate: null }).ok, false);
});

test("cost: hill factor raises fuel and marks it as an estimate", () => {
  const flat = computeTrip(base, { km: 880, fuel: petrol, fuelFactor: 1, tolls: noTolls() });
  const hill = computeTrip(base, { km: 880, fuel: petrol, fuelFactor: 1.15, tolls: noTolls() });
  assert.ok(hill.lines[0].amount > flat.lines[0].amount);
  assert.equal(hill.lines[0].trust, "estimate");
});

test("tolls: return trip on M-2 charges full fare both ways", () => {
  const steps = [{ ref: "M-2", km: 360 }, { ref: null, km: 20 }, { ref: "M-2", km: 360 }];
  const r = computeTolls([], steps, [m2], [], "car");
  assert.equal(r.total, 2860);
  assert.deepEqual(r.missing, []);
});

test("tolls: a short unnamed step does not split one motorway drive", () => {
  assert.deepEqual(motorwayDrives([{ ref: "M-2", km: 211 }, { ref: null, km: 0.4 }, { ref: "M-2", km: 128 }]), [{ ref: "M-2", km: 339 }]);
  const r = computeTolls([], [{ ref: "M-2", km: 211 }, { ref: null, km: 0.4 }, { ref: "M-2", km: 128 }], [m2], [], "car");
  assert.equal(r.items.length, 1);
  assert.equal(r.total, Math.round((1430 / 359) * 339));
});

test("tolls: partial motorway is charged per km; unknown motorway is flagged", () => {
  const r = computeTolls([], [{ ref: "M-2", km: 100 }, { ref: "M-15", km: 40 }], [m2], [], "wagon");
  assert.equal(r.total, Math.round((2390 / 359) * 100));
  assert.deepEqual(r.missing, ["M-15"]);
});

test("tolls: route near but not through a plaza is not charged; passing twice counts twice", () => {
  const plaza: TollPlaza = { id: "p", name: "Kala Shah Kaku", road: "N-5", lat: 31.7, lng: 74.27, headingDeg: null, axisDeg: null, fares: { car: 100 }, verifiedOn: null, sourceUrl: null };
  const through: LatLng[] = [[31.69, 74.27], [31.71, 74.27]];
  const nearby: LatLng[] = [[31.69, 74.275], [31.71, 74.275]]; // ~470 m east
  assert.equal(plazaPasses(through, plaza), 1);
  assert.equal(plazaPasses(nearby, plaza), 0);
  assert.equal(plazaPasses([...through, ...through.slice().reverse()], plaza), 2);
  const oneWay = { ...plaza, headingDeg: 0 }; // charges northbound only
  assert.equal(plazaPasses([...through, ...through.slice().reverse()], oneWay), 1);
  const r = computeTolls(through, [{ ref: "N-5", km: 30 }], [], [plaza], "car");
  assert.equal(r.total, 100);
  assert.deepEqual(r.missing, []);
});

test("tolls: long N-road without plaza data is flagged as incomplete", () => {
  const r = computeTolls([], [{ ref: "N-5", km: 15 }, { ref: "N-5", km: 15 }, { ref: "N-35", km: 5 }], [], [], "car");
  assert.deepEqual(r.missing, ["N-5"]);
});

test("tolls: a long route with no road names is flagged, a short one is not", () => {
  assert.equal(computeTolls([], [{ ref: null, km: 200 }], [m2], [], "car").noRoadNames, true);
  assert.equal(computeTolls([], [{ ref: null, km: 10 }], [m2], [], "car").noRoadNames, false);
  assert.equal(computeTolls([], [{ ref: "M-2", km: 200 }], [m2], [], "car").noRoadNames, false);
});

test("tolls: a long toll road Google names only AH1 is said to be missing, not left out", () => {
  const steps = [{ ref: "Turn left to merge onto AH1\nToll road", km: 332 }, { ref: "Continue onto Lahore - Islamabad Mtwy/M2\nToll road", km: 26 }];
  assert.deepEqual(computeTolls([], steps, [m2], [], "car").missing, ["AH1"]);
  assert.deepEqual(computeTolls([], [{ ref: "Continue onto M2/AH1\nToll road", km: 332 }], [m2], [], "car").missing, []);
});

test("roadRefs normalises spellings", () => {
  assert.deepEqual(roadRefs("M2;N 5"), ["M-2", "N-5"]);
  assert.deepEqual(roadRefs("Lahore-Islamabad Motorway (M-2)"), ["M-2"]);
  assert.deepEqual(roadRefs(null), []);
  assert.deepEqual(roadRefs("Turn left onto GT Rd/N-5/AH2\nContinue to follow N-5"), ["N-5"]); // its km count once
});

const route: RouteData = { km: 376, minutes: 260, line: [], steps: [{ ref: "M-2", km: 340 }, { ref: null, km: 36 }] };

test("planTrip: return doubles distance and charges tolls both ways", () => {
  const input = { ...base, to: P("islamabad") };
  const [ret] = planTrip(input, [route], ref).options;
  const [one] = planTrip({ ...input, trip: "oneway" }, [route], ref).options;
  assert.equal(ret.result.km, 752);
  assert.equal(one.result.km, 376);
  assert.equal(ret.tolls.items.length, 2);
  assert.equal(ret.tolls.total, 2 * one.tolls.total);
  assert.equal(ret.road, "M-2");
  assert.equal(ret.roadName, "M-2");
});

test("planTrip: hill fuel follows the road's climbing share; hill hotels follow where you stay", () => {
  assert.equal(planTrip(base, [route], ref).options[0].result.fuelFactor, 1); // no elevation data: flat
  assert.equal(planTrip(base, [{ ...route, hillShare: 1 }], ref).options[0].result.fuelFactor, 1.15);
  assert.equal(planTrip(base, [{ ...route, hillShare: 0.2 }], ref).options[0].result.fuelFactor, 1.03);
  const summer = { ...base, month: 7 };
  assert.equal(planTrip(summer, [route], ref, [false, true]).options[0].result.peakSeason, true); // Murree in the hills
  assert.equal(planTrip(summer, [route], ref, [true, false]).options[0].result.peakSeason, false); // only the start is
});

test("planTrip: missing fuel price is an error, never a zero cost", () => {
  assert.throws(() => planTrip(base, [route], { ...ref, fuel: [] }), MissingFuelPriceError);
  // The chosen fuel is priced, not the vehicle's usual one.
  const diesel: FuelPrice = { ...petrol, fuel: "diesel", price: 341 };
  assert.equal(planTrip({ ...base, fuel: "diesel" }, [route], { ...ref, fuel: [petrol, diesel] }).options[0].result.fuelPrice, 341);
  assert.equal(parseTripInput({ ...base, fuel: "kerosene" }).ok, false);
  const blankFuel = parseTripInput({ ...base, fuel: "" }); // older links: the vehicle's usual fuel
  assert.ok(blankFuel.ok && blankFuel.input.fuel === "petrol");
});

test("input: valid trip round-trips through the share link", () => {
  const trip = { ...base, stops: [P("islamabad"), { name: "Chai stop, near Kallar Kahar", lat: 32.77, lng: 72.7 }], roomRate: 12000, extra: 2000 };
  const parsed = parseTripInput(fromQuery(new URLSearchParams(toQuery(trip))));
  assert.ok(parsed.ok);
  if (parsed.ok) assert.deepEqual(parsed.input, trip); // names with commas survive
});

test("input: rejects bad values with plain messages", () => {
  const r = parseTripInput({ from: "lahore", to: "lahore", vehicle: "rocket", travellers: 0, nights: -1, style: "lux", extra: "abc" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.length >= 5);
});

test("input: prototype keys are not accepted as a style", () => {
  assert.equal(parseTripInput({ ...base, style: "toString" }).ok, false);
});

test("places: anywhere on Earth, names cleaned, no built-in city ids", () => {
  assert.deepEqual(parsePlace({ name: "Dubai", lat: 25.2, lng: 55.27 }), { name: "Dubai", lat: 25.2, lng: 55.27 }); // anywhere
  assert.equal(parsePlace({ name: "Nowhere", lat: 95, lng: 10 }), null);
  assert.equal(parsePlace({ name: "", lat: 31.5, lng: 74.3 }), null);
  assert.equal(parsePlace({ name: "x", lat: "NaN", lng: 74.3 }), null);
  assert.equal(parsePlace({ name: "Lahore\u0000\n", lat: 31.5, lng: 74.3 })?.name, "Lahore");
  assert.equal(parsePlace("lahore"), null);
  assert.deepEqual(parsePlace("31.5204,74.3587,Lahore"), P("lahore"));
  // The first visit starts with both boxes empty: not a valid trip until the traveller picks them.
  const empty = parseTripInput(DEFAULT_TRIP);
  assert.ok(!empty.ok && empty.errors.includes("from") && empty.errors.includes("to"));
});

test("places: start and destination closer than 1 km are the same place", () => {
  const r = parseTripInput({ ...base, to: { name: "Lahore again", lat: 31.5205, lng: 74.3588 } });
  assert.equal(r.ok, false);
});

test("hills: high ground that rises and falls around it, from elevation", () => {
  assert.equal(isHillAt(2290, 1200), true); // Murree
  assert.equal(isHillAt(980, 900), true); // Mingora, in the Swat valley
  assert.equal(isHillAt(540, 700), false); // Islamabad: the Margalla Hills nearby, but the city is low
  assert.equal(isHillAt(1610, 120), false); // Denver: high but flat
});

test("hills: the share of a road that climbs or drops 2% or more", () => {
  assert.equal(hillShareOf([200, 205, 210, 212, 215], 4), 0); // plains, 1 km steps
  assert.equal(hillShareOf([600, 600, 650, 700, 760], 4), 0.75); // the last 3 km climb
  assert.equal(hillShareOf([1600, 1605, 1610], 2), 0); // a high plateau is flat driving
  assert.equal(hillShareOf([100], 10), 0);
});

test("scene scenery: mountains from elevation, otherwise the latitude's climate", () => {
  assert.equal(sceneryOf(P("lahore")), "temperate");
  assert.equal(sceneryOf({ lat: 13.75, lng: 100.5 }), "tropical"); // Bangkok
  assert.equal(sceneryOf({ lat: 59.91, lng: 10.75 }), "cold"); // Oslo
  assert.equal(sceneryOf({ lat: 51.5, lng: -0.13 }), "temperate"); // London
});

test("polyline: encode is decode's inverse; resampling keeps the ends and spaces points evenly", () => {
  const line: LatLng[] = [[31.5204, 74.3587], [33.6844, 73.0479], [33.907, 73.3943]];
  assert.deepEqual(decodePolyline(encodePolyline(line)), line);
  const r = resampleLine([[0, 0], [0, 1], [0, 3]], 4);
  assert.deepEqual(r[0], [0, 0]);
  assert.deepEqual(r.at(-1), [0, 3]);
  assert.ok(Math.abs(r[1][1] - 1) < 1e-9 && Math.abs(r[2][1] - 2) < 1e-9, JSON.stringify(r));
});

test("scene route: places sit at their share of the road", () => {
  const line: LatLng[] = [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]];
  const { at, line: thin } = routeShape(line, [{ name: "A", lat: 0, lng: 0 }, { name: "B", lat: 0.01, lng: 1 }, { name: "C", lat: 0, lng: 4 }], 5);
  assert.equal(thin.length, 5);
  assert.deepEqual(at, [0, 0.25, 1]);
});

test("hotel slider: a chosen room rate replaces the style rate and is marked as the user's", () => {
  const r = computeTrip({ ...base, roomRate: 15000 }, { km: 600, fuel: petrol, fuelFactor: 1, tolls: noTolls() });
  const stay = r.lines.find((l) => l.category === "stay")!;
  assert.equal(stay.amount, 2 * 2 * 15000);
  assert.equal(stay.trust, "yours");
  assert.equal(r.rates.roomPerNight, 15000);
});

test("reprice: changing fuel average re-prices without new route data", () => {
  const tolls = noTolls(2860);
  const first = computeTrip(base, { km: 752, fuel: petrol, fuelFactor: 1, tolls });
  const again = repriceTrip({ ...base, mileage: 16 }, first, tolls);
  assert.equal(amounts(again.lines).fuel, Math.round((752 / 16) * 313));
  assert.equal(amounts(again.lines).toll, 2860);
});

test("input: hotel price outside the allowed range is rejected", () => {
  assert.equal(parseTripInput({ ...base, roomRate: 0 }).ok, false); // any currency, so only nonsense is out of range
  assert.equal(parseTripInput({ ...base, roomRate: "abc" }).ok, false);
  assert.equal(parseTripInput({ ...base, roomRate: "" }).ok, true);
});

test("rooms: the traveller's room count replaces the suggestion, and must fit the group", () => {
  const stay = (rooms: number | null) => computeTrip({ ...base, rooms }, { km: 600, fuel: petrol, fuelFactor: 1, tolls: noTolls() }).lines.find((l) => l.category === "stay")!.amount;
  assert.equal(stay(null), 2 * 2 * 9000); // 5 people: 2 rooms suggested
  assert.equal(stay(1), 2 * 1 * 9000); // a family sharing one room
  assert.equal(parseTripInput({ ...base, rooms: 6 }).ok, false); // more rooms than the 5 travellers
  const shared = parseTripInput(fromQuery(new URLSearchParams(toQuery({ ...base, rooms: 1 }))));
  assert.ok(shared.ok && shared.input.rooms === 1); // survives the share link
});

test("tolls: a van at a plaza with only a car rate is flagged, not silently free", () => {
  const plaza: TollPlaza = { id: "p", name: "Chenab", road: "N-5", lat: 31.7, lng: 74.27, headingDeg: null, axisDeg: null, fares: { car: 100 }, verifiedOn: null, sourceUrl: null };
  const r = computeTolls([[31.69, 74.27], [31.71, 74.27]], [{ ref: "N-5", km: 30 }], [], [plaza], "wagon");
  assert.equal(r.total, 0);
  assert.deepEqual(r.missing, ["N-5"]);
  assert.deepEqual(r.noFare, ["N-5"]); // we know the road, not the van rate: the message says so
});

test("tolls: a motorway crossing over a highway plaza is not charged; driving along that highway is", () => {
  // Plaza on a north–south highway (axis 0°). The motorway crosses it east–west, 0 m away.
  const plaza: TollPlaza = { id: "p", name: "Talib Wala", road: "N-60", lat: 31.94, lng: 73.16, headingDeg: null, axisDeg: 0, fares: { car: 100 }, verifiedOn: null, sourceUrl: null };
  const crossing: LatLng[] = [[31.94, 73.15], [31.94, 73.17]];
  const along: LatLng[] = [[31.93, 73.16], [31.95, 73.16]];
  const alongBack: LatLng[] = [[31.95, 73.16], [31.93, 73.16]];
  assert.equal(plazaPasses(crossing, plaza), 0);
  assert.equal(plazaPasses(along, plaza), 1);
  assert.equal(plazaPasses(alongBack, plaza), 1); // either way along the road
});

test("tolls: a plaza next to the motorway is not charged while the route says it is on the motorway", () => {
  // N-60 plaza 29 m from M-2, both running the same way (the Lahore–Islamabad case).
  const plaza: TollPlaza = { id: "p", name: "Talib Wala", road: "N-60", lat: 31.94, lng: 73.16, headingDeg: null, axisDeg: 0, fares: { car: 100 }, verifiedOn: null, sourceUrl: null };
  const line: LatLng[] = [[31.92, 73.1603], [31.94, 73.1603], [31.96, 73.1603]];
  const onM2 = [{ ref: "M-2", km: 4.4, from: 0 }];
  assert.equal(computeTolls(line, onM2, [], [plaza], "car").total, 0);
  assert.equal(computeTolls(line, [{ ref: "N-60", km: 4.4, from: 0 }], [], [plaza], "car").total, 100);
  assert.equal(computeTolls(line, [{ ref: "M-2", km: 4.4 }], [], [plaza], "car").total, 100); // no geometry: no veto
});

test("reverseRoute: step start indexes follow the reversed line", () => {
  const line: LatLng[] = [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]];
  const back = reverseRoute({ line, steps: [{ ref: "A", km: 1, from: 0 }, { ref: "B", km: 1, from: 3 }] });
  assert.deepEqual(back.steps.map((s) => [s.ref, s.from]), [["B", 0], ["A", 1]]);
  assert.deepEqual(back.line[1], [0, 3]); // B covers points 3–4 forward = 0–1 back
});

test("polyline: decodes Google's documented example", () => {
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

test("google steps: road numbers inside turn text are found", () => {
  assert.deepEqual(roadRefs("Merge onto M-2"), ["M-2"]);
  assert.deepEqual(roadRefs("Continue onto Lahore - Islamabad Motorway/M2"), ["M-2"]);
  assert.deepEqual(roadRefs("Turn right onto N-5"), ["N-5"]);
});

test("ways to save: priced with the real maths, biggest first, no road tip when tolls are incomplete", () => {
  const opt = (total: number, missing: string[] = []) => {
    const tolls = { ...noTolls(total), missing };
    return { road: "M-2", roadName: null, minutes: 60, line: [], tolls, passes: [], result: computeTrip(base, { km: 752, fuel: petrol, fuelFactor: 1, tolls }) };
  };
  const options = [opt(2860), opt(600)];
  const tips = waysToSave(base, options, 0);
  const save = (k: string) => tips.find((t) => t.kind === k && t.kind !== "share") as { save: number } | undefined;
  assert.equal(save("night")?.save, 2 * 9000 + 5 * 2000 + 300); // a night fewer: 2 rooms, food for 5, parking
  assert.equal(save("style")?.save, 2 * 2 * 4000 + 5 * 3 * 800); // economy: Rs 4,000 less a room, Rs 800 less food a day
  assert.deepEqual(tips.map((t) => t.kind), ["night", "style", "route"]); // biggest saving first
  assert.ok(tips.some((t) => t.kind === "route" && t.save === 2260));
  assert.ok(!waysToSave(base, [opt(2860), opt(600, ["M-9"])], 0).some((t) => t.kind === "route"));
  const kinds = (patch: Partial<TripInput>) => waysToSave({ ...base, ...patch }, [{ ...opt(0), result: computeTrip({ ...base, ...patch }, { km: 752, fuel: petrol, fuelFactor: 1, tolls: noTolls() }) }], 0).map((t) => t.kind);
  assert.ok(kinds({ stay: "own" }).includes("food") && !kinds({ stay: "own" }).includes("style")); // no hotel to make cheaper
  assert.ok(kinds({ meals: "home" }).includes("hotel")); // the food is as cheap as it gets
  // Abroad only the traveller's own prices count: no tip may swap them for our rupee figures.
  const abroad = { ...base, country: "DE", roomRate: 90, food: 30, fuelPrice: 1.8 };
  const de = [{ ...opt(0), result: computeTrip(abroad, { km: 300, fuel: null, fuelFactor: 1, tolls: noTolls(0) }) }];
  assert.deepEqual(waysToSave(abroad, de, 0).map((t) => t.kind), ["night", "share"]);
  assert.ok(waysToSave({ ...base, style: "eco", nights: 0 }, [opt(0)], 0).every((t) => t.kind === "share"));
});

test("hills: the fuel extra is scaled by the share of the road in the hills", () => {
  assert.equal(fuelFactorFor(0), 1);
  assert.equal(fuelFactorFor(), 1); // no elevation data
  assert.equal(fuelFactorFor(0.5), 1.075);
  assert.equal(fuelFactorFor(1), 1.15);
  assert.equal(fuelFactorFor(3), 1.15); // never more than the whole road
});

test("tolls: repeated passes of one plaza are grouped with a count", () => {
  const plaza = { kind: "plaza" as const, road: "N-5", name: "Chenab", amount: 100, trust: "estimate" as const, verifiedOn: null, sourceUrl: null };
  const m2 = { kind: "motorway" as const, road: "M-2", name: "M-2", km: 359, lengthKm: 359, amount: 1430, trust: "verified" as const, verifiedOn: "2026-07-10", sourceUrl: null };
  const g = groupTolls([plaza, m2, plaza, m2]);
  assert.deepEqual(g.map((x) => [x.item.name, x.count, x.amount]), [["Chenab", 2, 200], ["M-2", 2, 2860]]);
});

test("motorway option: asked for only when no route uses a motorway and the detour is small", async () => {
  const lahore: LatLng = [31.5204, 74.3587], murree: LatLng = [33.907, 73.3943], karachi: LatLng = [24.8607, 67.0011], hyderabad: LatLng = [25.396, 68.3578];
  assert.equal(bestMotorwayVia(lahore, murree)?.ref, "M-2");
  assert.equal(bestMotorwayVia(karachi, hyderabad), null); // no listed motorway near the way
  const gt: RouteData = { km: 342, minutes: 275, line: [], steps: [{ ref: "N-5", km: 300 }] };
  const viaM2: RouteData = { km: 429, minutes: 299, line: [], steps: [{ ref: "M-2", km: 338 }] };
  let asked: LatLng[] | null = null;
  const fetchRoutes = async (p: LatLng[]) => { asked = p; return [viaM2]; };
  assert.deepEqual(await withMotorwayOption([lahore, murree], [gt], fetchRoutes), [gt, viaM2]);
  assert.equal(asked!.length, 3); // through the M-2 point
  asked = null;
  assert.deepEqual(await withMotorwayOption([lahore, murree], [viaM2], fetchRoutes), [viaM2]); // already has one
  assert.deepEqual(await withMotorwayOption([lahore, [32.5, 73.5], murree], [gt], fetchRoutes), [gt]); // stops: no
  assert.equal(asked, null);
  const failing = async () => { throw new Error("down"); };
  assert.deepEqual(await withMotorwayOption([lahore, murree], [gt], failing), [gt]); // the direct route still answers
});

test("highway option: asked for only when every road is mainly a motorway", async () => {
  const lahore: LatLng = [31.4688, 74.2671], islamabad: LatLng = [33.7942, 73.1238];
  const m2: RouteData = { km: 400, minutes: 307, line: [], steps: [{ ref: "Continue onto M2", km: 350 }] };
  const gt: RouteData = { km: 326, minutes: 419, line: [], steps: [{ ref: "Turn left onto GT Rd/N-5/AH2", km: 250 }] };
  let asked = 0;
  const gives = (r: RouteData) => async () => { asked++; return [r]; };
  assert.deepEqual(await withHighwayOption([lahore, islamabad], [m2, m2, m2], gives(gt)), [m2, m2, gt]);
  assert.deepEqual(await withHighwayOption([lahore, islamabad], [m2], gives(m2)), [m2]); // no highway to offer
  asked = 0;
  assert.deepEqual(await withHighwayOption([lahore, islamabad], [m2, gt], gives(gt)), [m2, gt]); // already has one
  assert.deepEqual(await withHighwayOption([lahore, [32.5, 73.5], islamabad], [m2], gives(gt)), [m2]); // stops: no
  assert.equal(asked, 0);
  assert.deepEqual(await withHighwayOption([lahore, islamabad], [m2], async () => { throw new Error("down"); }), [m2]);
});

test("roadsApart: roads with one main road are told apart by what each alone takes", () => {
  // Google's three roads from Lahore to Dino Valley, shortened.
  const end = { ref: "Continue onto Islamabad Motorways Link Rd/Srinagar Hwy", km: 23 };
  const plain = { steps: [{ ref: "Continue onto M2\nToll road", km: 350 }, end] };
  const east = { steps: [{ ref: "Continue onto Lahore Eastern Bypass/Sialkot - Lahore Mwy/M-11", km: 13 }, { ref: "Take the exit onto Lahore - Islamabad Mtwy/AH1/M2", km: 317 }, end] };
  const chakwal = { steps: [{ ref: "Continue onto M2\nToll road", km: 264 }, { ref: "Turn left onto Mandra Rd/Mandra-Chakwal Rd\nContinue to follow Mandra-Chakwal Rd", km: 61 }, { ref: "Merge onto GT Rd/N-5/AH2", km: 19 }] };
  const gt = { steps: [{ ref: "Turn left onto GT Rd/N-5/AH2", km: 250 }] };
  assert.deepEqual(roadsApart([plain, east, chakwal]), [undefined, "M-11", "Mandra Rd"]);
  // A road the other one only touches still sets them apart (Lahore–Multan).
  assert.deepEqual(roadsApart([{ steps: [{ ref: "M-3", km: 228 }, { ref: "N-5", km: 1 }] }, { steps: [{ ref: "M-3", km: 228 }, { ref: "N-5", km: 32 }] }]), [undefined, "N-5"]);
  assert.deepEqual(roadsApart([plain, gt]), [undefined, undefined]); // the main road says enough
});

test("store: memory fallback counts, expires and caches JSON", async () => {
  assert.equal(await incr("t:count", 60), 1);
  assert.equal(await incr("t:count", 60), 2);
  await setJSON("t:json", { a: 1 }, 60);
  assert.deepEqual(await getJSON("t:json"), { a: 1 });
  await setJSON("t:old", 1, -1); // already expired
  assert.equal(await getJSON("t:old"), null);
});

test("fuel API: newest price in effect, skipping tomorrow's and misread rows", () => {
  const row = (effectiveDate: string, pricePkr: unknown, unit = "litre") => ({ effectiveDate, pricePkr, unit });
  const rows = [row("2026-12-25", 305), row("2026-12-29", 304), row("2026-12-28", 303), row("2026-12-30", 306), row("2026-12-29", 3.05), row("2026-12-29", "301"), row("2026-12-29", 294, "kg"), null];
  const got = currentPrice(rows, "petrol", "2026-12-29");
  assert.deepEqual([got?.price, got?.effectiveFrom], [304, "2026-12-29"]);
  assert.equal(currentPrice(rows, "petrol", "2026-12-30")?.price, 306);
  for (const bad of [{ error: "down" }, [], null]) assert.equal(currentPrice(bad, "petrol", "2026-12-30"), null);
  assert.equal(todayInPakistan(new Date("2026-12-29T19:30:00Z")), "2026-12-30");
});

test("fuel: the newest price per fuel wins, and a stored one wins a tie", () => {
  const at = (fuel: "petrol" | "diesel", price: number, effectiveFrom: string): FuelPrice => ({ ...petrol, fuel, price, effectiveFrom });
  const got = newestPerFuel([at("diesel", 313, "2026-12-30"), at("petrol", 306, "2026-12-30"), at("petrol", 307, "2026-12-31"), at("diesel", 999, "2026-12-30")]);
  assert.deepEqual(got.map((f) => [f.fuel, f.price]), [["petrol", 307], ["diesel", 313]]);
});

test("fuel: the traveller's own petrol price replaces ours, stays in the link, and clearing it brings ours back", () => {
  const ours = computeTrip(base, { km: 600, fuel: petrol, fuelFactor: 1, tolls: noTolls() });
  const typed = { ...base, fuelPrice: 320 }, own = repriceTrip(typed, ours, noTolls());
  assert.deepEqual([own.fuelPrice, own.lines[0].amount, own.lines[0].trust], [320, 16000, "yours"]);
  const back = parseTripInput(fromQuery(new URLSearchParams(toQuery(typed))));
  assert.ok(back.ok && back.input.fuelPrice === 320);
  assert.equal(repriceTrip(base, own, noTolls()).fuelPrice, petrol.price);
});

test("fuel abroad: per litre in the country's currency; old, excluded and odd figures are left out", () => {
  const row = (more: object) => ({ currency: "EUR", unit: "liter", prices: { gasoline: 1.8241, diesel: 2.0662 }, fetched_at: "2026-12-27T18:32:59+03:00", is_excluded: false, ...more });
  const got = worldPrices({ data: {
    DE: row({}), PK: row({ currency: "PKR" }), MR: row({ currency: "MRU", is_excluded: true }), GM: row({ currency: "GMD", fetched_at: "2026-10-11T00:00:00Z" }), CU: row({ currency: "USD" }),
    US: row({ currency: "USD", unit: "gallon", units: { gasoline: "gallon", diesel: "gallon" }, prices: { gasoline: 3.7854, diesel: null } }),
    AG: row({ currency: "XCD", units: { gasoline: "imperial_gallon", diesel: "barrel" }, prices: { gasoline: 18, diesel: 18 } }),
    FR: row({ prices: { gasoline: "1.9", diesel: 0 } }), IT: null,
  } }, new Date("2026-12-30T00:00:00Z"));
  assert.deepEqual(Object.keys(got).sort(), ["AG", "DE", "US"]);
  assert.deepEqual(got.DE.map((f) => [f.fuel, f.price, f.effectiveFrom, f.average]), [["petrol", 1.8241, "2026-12-27", true], ["diesel", 2.0662, "2026-12-27", true]]);
  assert.deepEqual([got.US.map((f) => f.price), got.AG.map((f) => f.price)], [[1], [3.9594]]);
  assert.throws(() => worldPrices({ data: {} }));
  // Used until the traveller types their own, and marked an estimate; without either there is no made-up price.
  const road: RouteData[] = [{ km: 100, minutes: 60, line: [[52.5, 13.4], [48.1, 11.6]], steps: [] }], trip: TripInput = { ...abroad, trip: "oneway", mileage: 10 };
  const fuel = (own: number | null) => planTrip({ ...trip, fuelPrice: own }, road, { ...ref, fuel: got.DE }).options[0].result;
  assert.deepEqual([fuel(null).fuelPrice, fuel(null).lines[0].trust, fuel(1.9).fuelPrice, fuel(1.9).lines[0].trust], [1.8241, "estimate", 1.9, "yours"]);
  assert.throws(() => planTrip({ ...trip, fuelPrice: null }, road, { ...ref, fuel: [] }), MissingFuelPriceError);
});

test("fuel: days since a price took effect", () => {
  assert.equal(daysSince("2026-12-01", new Date("2026-12-17T10:00:00Z")), 16);
  assert.equal(daysSince("2026-12-17", new Date("2026-12-17T10:00:00Z")), 0);
});

test("rental: the traveller's rent for each day of the trip; own car adds nothing", () => {
  const o = { km: 600, fuel: petrol, fuelFactor: 1, tolls: noTolls() };
  const rented = computeTrip({ ...base, rental: true, rent: 7500 }, o), own = computeTrip(base, o);
  assert.deepEqual(rented.lines.find((l) => l.category === "rental"), { category: "rental", amount: 3 * 7500, trust: "yours" }); // 2 nights: 3 days
  assert.equal(own.lines.some((l) => l.category === "rental"), false);
  assert.equal(rented.total - own.total, 22500);
});

test("season: summer raises the typical hill hotel rate, never a rate the traveller typed or a plains trip", () => {
  const o = { km: 600, fuel: petrol, fuelFactor: 1, tolls: noTolls() };
  assert.equal(computeTrip({ ...base, month: 7 }, { ...o, hill: true }).rates.roomPerNight, 12200); // 9000 × 1.35, to Rs 100
  assert.equal(computeTrip({ ...base, month: 12 }, { ...o, hill: true }).rates.roomPerNight, 9000);
  assert.equal(computeTrip({ ...base, month: 7 }, o).rates.roomPerNight, 9000); // not a hill trip
  assert.equal(computeTrip({ ...base, month: 7, roomRate: 7000 }, { ...o, hill: true }).rates.roomPerNight, 7000);
  const r = planTrip({ ...base, month: 7 }, [{ km: 340, minutes: 300, line: [], steps: [] }], ref, [false, true]);
  assert.equal(r.options[0].result.peakSeason, true); // Murree is in the hills (elevation says so)
  assert.equal(repriceTrip({ ...base, month: 1 }, r.options[0].result, r.options[0].tolls).peakSeason, false); // re-priced in the browser
});

test("passes: found on the route line, closed only outside their open months", () => {
  const viaBabusar: LatLng[] = [[34.9, 73.65], [35.15, 74.05], [35.4, 74.3]];
  assert.deepEqual(passesOn(viaBabusar), ["babusar"]);
  assert.deepEqual(passesOn([[31.5, 74.3], [33.7, 73.0]]), []);
  assert.deepEqual(closedPasses(["babusar"], 1), ["babusar"]);
  assert.deepEqual(closedPasses(["babusar"], 7), []);
  assert.deepEqual(closedPasses(["babusar"], null), []); // no month, no warning (the result shows the usual months)
});

test("input: rental and month survive the share link and are checked", () => {
  const r = parseTripInput(fromQuery(new URLSearchParams(toQuery({ ...base, rental: true, rent: 7500, month: 6 }))));
  assert.ok(r.ok && r.input.rental && r.input.rent === 7500 && r.input.month === 6);
  const plain = parseTripInput(fromQuery(new URLSearchParams(toQuery(base))));
  assert.ok(plain.ok && plain.input.rental === false && plain.input.rent === null && plain.input.month === null);
  const bad = parseTripInput({ ...base, rental: "maybe", month: 13 });
  assert.ok(!bad.ok && bad.errors.includes("rental") && bad.errors.includes("month"));
  // A rental car always needs its rent; so does an old link's hired car, which never carried one.
  for (const raw of [{ ...base, rental: true }, { ...base, rental: undefined, hire: "1" }, { ...base, rental: true, rent: 0 }]) {
    const r = parseTripInput(raw);
    assert.ok(!r.ok && r.errors.join() === "rent");
  }
});

test("input: a damaged share link fails with keys the screen can explain", () => {
  const r = parseTripInput(fromQuery(new URLSearchParams("from=31.5,74.3,Lahore&to=nowhere&vehicle=sedan")));
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.includes("to"));
});

test("any country: the traveller's prices are required where we hold none, and survive the share link", () => {
  const r = parseTripInput(fromQuery(new URLSearchParams(toQuery(abroad))));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.input, abroad);
  const bare = parseTripInput({ ...abroad, fuelPrice: null, roomRate: null, food: null });
  assert.ok(!bare.ok && ["roomRate", "food"].every((e) => bare.errors.includes(e as never)));
  assert.ok(parseTripInput({ ...abroad, roomRate: null, nights: 0 }).ok); // a day trip needs no hotel price
  assert.ok(parseTripInput({ ...abroad, rental: true, rent: 45 }).ok);
  assert.ok(!parseTripInput({ ...abroad, country: "Germany" }).ok);
  const link = new URLSearchParams(toQuery(base));
  assert.equal(link.get("country"), "PK"); // always in the link, so one without it is known to be old
  link.delete("country");
  const old = parseTripInput(fromQuery(link));
  assert.ok(old.ok && old.input.country === "PK");
});

test("places: Google's id survives the share link, names keep their commas, a bad id is dropped", () => {
  const paris = { name: "Paris, Texas", lat: 33.66, lng: -95.55, id: "ChIJ_a-1:x" };
  const r = parseTripInput(fromQuery(new URLSearchParams(toQuery({ ...base, to: paris }))));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.input.to, paris);
  assert.deepEqual(parsePlace("33.66,-95.55,Paris, Texas"), { name: "Paris, Texas", lat: 33.66, lng: -95.55 });
  assert.deepEqual(parsePlace({ name: "x", lat: 1, lng: 2, id: "../a" }), { name: "x", lat: 1, lng: 2 });
});

test("road names: the provider's abroad, else the number read from the turns", () => {
  assert.equal(roadOf({ name: "A9", steps: [{ ref: "Merge onto M-2", km: 9 }] }), "A9");
  assert.equal(roadOf({ steps: [{ ref: "Merge onto M-2", km: 9 }] }), "M-2");
  assert.equal(roadOf({ steps: [] }), null);
});

test("any country: typed prices, no parking or hill rules, tolls from the route provider", () => {
  const out = { km: 585, minutes: 360, line: [[52.52, 13.405], [48.137, 11.575]] as LatLng[], steps: [{ ref: "A 9", km: 585 }] };
  const plan = planTrip(abroad, [{ ...out, toll: { amount: 12.5, currency: "EUR" } }], { ...ref, fuel: [] });
  const o = plan.options[0], by = amounts(o.result.lines);
  assert.equal(by.fuel, Math.round((1170 / 12) * 1.8)); // return: 1,170 km at the typed price
  assert.equal(by.toll, 26); // 12.50 each way, rounded
  assert.equal(by.food, 5 * 3 * 40);
  assert.equal(by.stay, 2 * 2 * 110);
  assert.equal(by.parking, undefined);
  assert.equal(o.result.fuelFactor, 1); // Germany is north of 34.5° but not Pakistan's hills
  assert.equal(o.result.lines.find((l) => l.category === "fuel")?.trust, "yours");
  assert.equal(o.tolls.unknown, false);
  // Unknown to the provider, priced in another currency, or with no price: not counted, and said so.
  for (const toll of [undefined, { amount: 9, currency: "CHF" }, { amount: null, currency: "" }]) {
    const t = planTrip(abroad, [{ ...out, toll }], ref).options[0].tolls;
    assert.ok(t.unknown && t.total === 0);
  }
  assert.equal(planTrip(abroad, [{ ...out, toll: null }], ref).options[0].tolls.unknown, false); // no tolls on the road
  // Pakistan keeps its own fuel price and toll data, whatever the provider says.
  assert.equal(planTrip(base, [{ ...route, toll: { amount: 5, currency: "USD" } }], ref).options[0].tolls.items[0].road, "M-2");
});

test("google tolls: no tollInfo or toll warning means no tolls, either without a price means unknown", () => {
  assert.equal(googleToll({}), null);
  assert.equal(googleToll({ travelAdvisory: {}, warnings: ["This route includes a highway."] }), null); // Berlin–Munich
  assert.deepEqual(googleToll({ travelAdvisory: {}, warnings: ["This route has tolls."] }), { amount: null, currency: "" }); // Paris–Lyon
  assert.deepEqual(googleToll({ travelAdvisory: { tollInfo: {} } }), { amount: null, currency: "" });
  assert.deepEqual(googleToll({ travelAdvisory: { tollInfo: { estimatedPrice: [{ currencyCode: "EUR", units: "12", nanos: 500000000 }] } } }), { amount: 12.5, currency: "EUR" });
});

test("money: rupees keep their own format, other currencies use the platform's", () => {
  assert.equal(currencyOf("DE"), "EUR");
  assert.equal(currencyOf("GB"), "GBP");
  assert.equal(currencyOf("ZZ"), null);
  const t = { dateLocale: "en-GB", rs: (n: number) => `Rs ${n}`, lakh: (x: string) => x };
  assert.equal(withCurrency(t, "PKR").rs(5), "Rs 5");
  assert.equal(withCurrency(t, "EUR").rs(1234.4), "€1,234");
  assert.equal(withCurrency(t, "EUR").rs(1.8), "€1.80"); // a litre of fuel keeps its cents
  assert.equal(withCurrency(t, "EUR").rs(40), "€40");
  assert.equal(withCurrency(t, null).rs(1234), "1,234");
});

test("stopIndexFor: a stop picked on the map goes where it adds the least driving", () => {
  const trip = { from: P("lahore"), to: P("murree"), stops: [P("islamabad")] };
  assert.equal(stopIndexFor({ ...trip, stops: [] }, { name: "Gujranwala", lat: 32.16, lng: 74.19 }), 0);
  assert.equal(stopIndexFor(trip, { name: "Gujranwala", lat: 32.16, lng: 74.19 }), 0); // before Islamabad
  assert.equal(stopIndexFor(trip, { name: "Bhara Kahu", lat: 33.74, lng: 73.18 }), 1); // after it, towards Murree
});

test("share link: carries the road picked, so the link, its picture and the message show one total", () => {
  const plan = (roads: (string | null)[]) => ({ input: base, options: roads.map((road) => ({ road })) as RouteOption[] });
  const opened = (p: ReturnType<typeof plan>, i: number) => pickedRoad(p.options, new URLSearchParams(shareQuery(p, i)).get("road"));
  for (const roads of [["N-5", "M-2"], ["M-2", "M-2"], [null, null]]) for (const i of [0, 1]) assert.equal(opened(plan(roads), i), i);
  assert.ok(!shareQuery(plan(["M-2"]), 0).includes("road="));
  assert.equal(pickedRoad(plan(["N-5", "M-2"]).options, null), 0); // older links
  assert.equal(pickedRoad(plan(["N-5"]).options, "M-2"), 0); // that road is no longer offered
  assert.ok(parseTripInput(fromQuery(new URLSearchParams(shareQuery(plan(["N-5", "M-2"]), 1)))).ok);
});

test("vehicles: every model fits its type's limits and survives the share link", () => {
  const link = (t: TripInput) => parseTripInput(fromQuery(new URLSearchParams(toQuery(t))));
  for (const m of MODELS) {
    assert.ok(VEHICLES.some((v) => v.id === m.vehicle) && m.mileage >= LIMITS.mileage.min && m.mileage <= LIMITS.mileage.max);
    const r = link({ ...base, vehicle: m.vehicle, model: m.id, mileage: m.mileage, fuel: m.fuel });
    assert.ok(r.ok && r.input.model === m.id);
  }
  const wrongType = link({ ...base, vehicle: "van", model: "alto" });
  assert.ok(wrongType.ok && wrongType.input.model === null);
});

test("vehicles: the traveller's own, on a fuel we hold no price for, is priced with what they typed", () => {
  const own: TripInput = { ...base, vehicle: "other", model: " My EV\u0000 ", fuel: "electric", mileage: 6, fuelPrice: 60 };
  const r = parseTripInput(fromQuery(new URLSearchParams(toQuery(own))));
  assert.ok(r.ok && r.input.model === "My EV" && r.input.fuel === "electric");
  const plan = planTrip(r.input, [{ km: 300, minutes: 240, line: [[31.5, 74.3], [33.7, 73]], steps: [] }], ref);
  const fuel = plan.options[0].result.lines.find((l) => l.category === "fuel")!;
  assert.deepEqual([fuel.amount, fuel.trust], [6000, "yours"]); // 600 km both ways / 6 km per kWh x Rs 60
  const noPrice = parseTripInput({ ...own, fuelPrice: null });
  assert.ok(!noPrice.ok && noPrice.errors.includes("fuelPriceIn"));
});

test("toll names: the data is in English, and Urdu names every plaza", () => {
  for (const { name } of plazaSeed) {
    assert.ok(!/\p{Script=Arabic}/u.test(name), name);
    assert.ok(ur.dataNames[name.replace(/^Near /, "")], `no Urdu name for ${name}`);
  }
});

test("getRoutes: no road between the places is told apart from a service that fails", async () => {
  const realFetch = globalThis.fetch, realKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "test";
  try {
    globalThis.fetch = async () => Response.json({}); // what Google sends for Lahore to New York
    await assert.rejects(getRoutes([[31.52, 74.35], [40.71, -74]], true), NoRouteError);
    globalThis.fetch = async () => new Response("busy", { status: 503 });
    await assert.rejects(getRoutes([[31.52, 74.35], [40.71, -74]], true), (e) => e instanceof RoutingError && !(e instanceof NoRouteError));
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = realKey;
  }
});

test("getRoutes: a place with no road at its point is measured to the nearest town that has one", async () => {
  const realFetch = globalThis.fetch, realKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "test";
  const OFF = 36.41, TOWN = 36.33; // Hunza's point, Karimabad
  try {
    globalThis.fetch = async (url, init) => {
      const u = String(url), body = init?.body ? JSON.parse(String(init.body)) : {};
      const latOf = (w: { location: { latLng: { latitude: number } } }) => w.location.latLng.latitude;
      const place = (id: string, latitude: number) => ({ id, displayName: { text: body.languageCode === "ur" ? "کریم آباد" : id }, location: { latitude, longitude: 74.66 } });
      if (u.includes("searchNearby")) return Response.json({ places: [place("Hunza Nagar", OFF), place("Karimabad", TOWN)] });
      if (u.includes("computeRouteMatrix")) return Response.json(body.destinations.map((d: { waypoint: Parameters<typeof latOf>[0] }, destinationIndex: number) => ({ originIndex: 0, destinationIndex, condition: latOf(d.waypoint) === OFF ? "ROUTE_NOT_FOUND" : "ROUTE_EXISTS" })));
      if (u.includes("computeRoutes")) return Response.json(latOf(body.destination) === OFF ? {} : { routes: [{ distanceMeters: 571000, duration: "36000s", polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC" }, legs: [{ steps: [] }] }] });
      return Response.json({});
    };
    const [r] = await getRoutes([[33.7, 73.04], [34.33, 73.2], [OFF, 74.55]], true);
    assert.equal(r.km, 571);
    assert.deepEqual(r.towns, [null, null, { en: "Karimabad", ur: "کریم آباد" }]);
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = realKey;
  }
});

test("drive: pulls away gently, keeps to the top speed, and stops at its goal without passing it", () => {
  for (const [goal, dt] of [[120, 1 / 60], [120, 1 / 20], [-120, 1 / 60], [0.5, 1 / 60]]) {
    let at = 0, v = 0, frames = 0;
    while (at !== goal && frames++ < 2000) {
      const next = drive(at, v, goal, dt);
      assert.ok(Math.abs(next.v) <= TOP_SPEED && Math.abs(next.at) <= Math.abs(goal));
      if (next.v) assert.ok(Math.abs(next.v - v) <= 14 * dt + 1e-9, "no jump in speed");
      ({ at, v } = next);
    }
    assert.equal(at, goal);
    assert.equal(v, 0);
  }
});

test("land: level beside the road whatever the country, and never below it", () => {
  for (const looks of Object.values(LOOKS)) {
    for (let i = 0; i < 400; i++) {
      const [x, z] = [i * 13.7 - 2700, i * -7.3 + 900], shape = terrain(looks, (i % 11) / 10, (i % 3) / 2);
      assert.equal(landHeight(shape, x, z, FLAT), 0);
      const h = landHeight(shape, x, z, FLAT + i);
      assert.ok(h >= 0 && h <= shape.roll + shape.peak);
    }
  }
});

test("along: between evenly spaced values, held at the ends; the loop joins up", () => {
  assert.equal(along([0, 1, 0], 0.25), 0.5);
  assert.equal(along([0.2, 1], -3), 0.2);
  assert.equal(along([0.2, 1], 3), 1);
  for (const xs of Object.values(LOOP)) { assert.equal(xs.length, 21); assert.equal(xs[0], xs.at(-1)); }
});

test("roadLand: city where the turns are, motorway on its long stretch, mountains from the ground around the road", () => {
  const steps = [...Array.from({ length: 10 }, () => ({ ref: "Turn left", km: 1 })), { ref: "Merge onto M-2", km: 340 }, { ref: "Continue onto N-75", km: 50 }];
  const land = roadLand(steps, Array.from({ length: LAND_POINTS }, (_, i) => (i < 30 ? 20 : i < 35 ? 430 : 1200)), [0, 1]);
  assert.equal(land.town[0], 1);
  assert.equal(land.town[20], 0); // out on the motorway
  assert.equal(land.town.at(-1), 0.5); // the destination is at least a town
  assert.deepEqual([land.fast[0], land.fast[20], land.fast.at(-1)], [0, 1, 0]);
  assert.deepEqual([land.rise[0], land.rise[32], land.rise.at(-1)], [0, 0.5, 1]);
  assert.ok(roadLand([], [], [0, 1]).rise.every((r) => r === 0)); // no elevation data: plains
});

test("lightAt: the day runs from sunrise to dusk with no gap between its hours", () => {
  assert.equal(hourOf(null), 0);
  assert.equal(hourOf(1), 1);
  for (let h = 0; h <= 1.0001; h += 0.01) { const { a, b, k } = lightAt(h); assert.ok(a.at <= h + 1e-9 && b.at >= a.at && k >= 0 && k <= 1); }
  assert.equal(lightAt(1).a.night, 1);
});

test("roadRelief: one request for the sides of every road, the road's own heights asked for once", async () => {
  const { fetch } = globalThis, key = process.env.GOOGLE_MAPS_API_KEY, asked: URL[] = [];
  process.env.GOOGLE_MAPS_API_KEY = "test";
  // The road lies at 100 m; the ground beside the first road is at 100 m too, beside the second at 900 m.
  globalThis.fetch = (async (u: string) => {
    const url = new URL(u); asked.push(url);
    const n = Number(url.searchParams.get("samples")), high = (i: number) => (n || i < 12 ? 100 : 900);
    return Response.json({ status: "OK", results: Array.from({ length: n || 24 }, (_, i) => ({ elevation: high(i) })) });
  }) as typeof globalThis.fetch;
  try {
    const roads = [{ line: [[1, 1], [1, 2]] as LatLng[], km: 111 }, { line: [[2, 1], [2, 1.5], [2, 2]] as LatLng[], km: 111 }];
    for (const r of roads) assert.equal(await hillShare(r.line, r.km), 0);
    const relief = await roadRelief(roads, 3);
    assert.deepEqual(relief.map((r) => r.at(-1)), [0, 800]); // a level valley road still has its mountains
    assert.equal(asked.filter((u) => u.searchParams.has("locations")).length, 1);
    assert.equal(asked.length, 3);
  } finally {
    globalThis.fetch = fetch;
    if (key == null) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = key;
  }
});

test("vehicle shapes: smooth lines pass through their points and every vehicle stands on its wheels", () => {
  for (const id of ["small", "sedan", "suv", "van", "other"]) {
    const s = shapeOf(id);
    for (const [x, y] of s.belt) assert.ok(Math.abs(lineAt(s.belt, x) - y) < 1e-9);
    for (const [x, y] of [...bodyOutline(s), ...roofLine(s)]) assert.ok(Number.isFinite(x) && y >= s.sill - 1e-9 && y < 2.2);
  }
});

test("exactFirst: the place named exactly as typed leads, the rest keep their order", () => {
  const list = (...names: string[]) => names.map((main) => ({ id: main, main, secondary: "" }));
  assert.deepEqual(exactFirst(list("مریوان", "مری", "مریدکے"), "مری ").map((s) => s.main), ["مری", "مریوان", "مریدکے"]);
  assert.deepEqual(exactFirst(list("Lahore Fort", "Lahore"), "lahor").map((s) => s.main), ["Lahore Fort", "Lahore"]);
});

test("movedPlace: the first place is the start and the last the destination, whatever moved", () => {
  const trip = { from: P("lahore"), stops: [P("islamabad")], to: P("murree") };
  const order = (i: number, to: number) => { const m = movedPlace(trip, i, to); return [m.from, ...m.stops, m.to].map((p) => p.name); };
  const [l, i, m] = [trip.from, trip.stops[0], trip.to].map((p) => p.name);
  assert.deepEqual(order(0, 2), [i, m, l]);
  assert.deepEqual(order(2, 0), [m, l, i]);
  assert.deepEqual(order(1, 0), [i, l, m]);
  assert.deepEqual([trip.from.name, trip.stops.length], [l, 1]); // the trip itself is left alone
  assert.equal(movedPlace({ ...trip, stops: [] }, 0, 1).from.name, m);
});

test("navigate: the Google Maps link keeps the start, the stops in order and the destination", () => {
  const a = { name: "A", lat: 31.52, lng: 74.36, id: "idA" }, b = { name: "B", lat: 32.94, lng: 73.73 }, c = { name: "C", lat: 33.7, lng: 73.04, id: "idC" };
  const q = new URL(navigateUrl([a, b, c])).searchParams;
  assert.deepEqual([q.get("origin"), q.get("waypoints"), q.get("destination"), q.get("travelmode")], ["A", "32.94,73.73", "C", "driving"]);
  assert.deepEqual([q.get("origin_place_id"), q.get("destination_place_id"), q.get("waypoint_place_ids")], ["idA", "idC", null]);
  assert.equal(new URL(navigateUrl([b, a, c])).searchParams.get("waypoints"), "A");
  assert.equal(new URL(navigateUrl([a, c])).searchParams.has("waypoints"), false);
});

test("some litres of hi-octane are counted at their own price, the rest at the petrol price", () => {
  const litres = 600 / 12, own = { fuelFactor: 1, km: 600, fuel: petrol, tolls: noTolls() };
  const mix = { ...base, octane: 5, octanePrice: 400 }, r = computeTrip(mix, own);
  assert.equal(r.lines[0].amount, Math.round(5 * 400 + (litres - 5) * petrol.price));
  assert.equal(r.octane, 5);
  // Never more than the trip burns, and only with petrol.
  assert.equal(computeTrip({ ...mix, octane: 90 }, own).lines[0].amount, litres * 400);
  assert.equal(computeTrip({ ...mix, fuel: "diesel" }, own).octane, 0);
  const link = (i: TripInput) => parseTripInput(fromQuery(new URLSearchParams(toQuery(i)))), back = link(mix);
  assert.ok(back.ok && back.input.octane === 5 && back.input.octanePrice === 400);
  const dropped = link({ ...mix, fuel: "diesel" });
  assert.ok(dropped.ok && dropped.input.octane === 0 && dropped.input.octanePrice === null);
  const noPrice = parseTripInput({ ...mix, octanePrice: null }), junk = parseTripInput({ ...mix, octane: -3 });
  assert.ok(!noPrice.ok && noPrice.errors.includes("fuelPriceIn"));
  assert.ok(!junk.ok && junk.errors.includes("octane"));
});

test("highlight marks are only in texts that draw them, in pairs", () => {
  const drawn = /^\s*(sub: "\*\*|nextHint|hint|\[|intro|\w+Body: ")/;
  for (const lang of ["en", "ur"]) {
    const marked = readFileSync(new URL(`../i18n/${lang}.ts`, import.meta.url), "utf8").split("\n").filter((l) => l.includes("**") && !l.startsWith("//"));
    assert.ok(marked.length > 20);
    for (const line of marked) {
      assert.match(line, drawn);
      assert.equal(line.split("**").length % 2, 1, line);
    }
  }
});
