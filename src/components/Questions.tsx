"use client";
// Five short questions, one decision each: who is going, the vehicle, its fuel, where they sleep, how they eat.
// Each answer decides what is asked next: no hotel questions for a stay with family. Every answer starts filled in, so "Next" alone always works.
import { Rich } from "./Rich";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { VEHICLES, MODELS, ELECTRIC_AVERAGE, FUELS, holdsFuelPrice, modelOf, unitOf, LIMITS, STYLES, HOME_FOOD_PER_DAY, QUICK_TRAVELLERS, MONTHS, currencyOf, hasLocalData, type FuelPrice, type FuelType, type Meals, type StyleId } from "@/lib/data.ts";
import { DEFAULT_TRIP, type TripInput } from "@/lib/input.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { dirOf } from "@/i18n/locales.ts";
import { Button, Chip, FuelCredit, FuelPump, Icon, NumberField, Slider, Stepper, radioKeys } from "./ui";
import { GroupPicture } from "./GroupPicture";
import { VehiclePicture } from "./VehiclePicture";
import { fuelCost, octaneIn } from "@/lib/cost.ts";
import { dateLabel, fuelMix, fuelName, mileageHint, named } from "./format";
import { QUESTIONS } from "./useTrip";

type Update = (p: Partial<TripInput>) => void;

// Today's prices in a country, from the same data the estimate uses. Loaded once per visit; none until they are here.
const fuelRequests = new Map<string, Promise<FuelPrice[]>>(), NO_PRICES: FuelPrice[] = [];
export function useFuelPrices(country: string | null) {
  const [got, setGot] = useState<{ country: string; prices: FuelPrice[] } | null>(null);
  useEffect(() => {
    if (!country) return;
    const request = fuelRequests.get(country) ?? fetch(`/api/fuel?country=${country}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => (Array.isArray(d?.fuel) ? d.fuel : []))
      .catch(() => { fuelRequests.delete(country); return []; }); // try again next time the question opens
    fuelRequests.set(country, request);
    let live = true;
    request.then((prices) => { if (live) setGot({ country, prices }); });
    return () => { live = false; };
  }, [country]);
  return got?.country === country ? got.prices : NO_PRICES;
}

// focusable: this one takes the keyboard when none is chosen (a price was typed instead).
function OptionCard({ selected, focusable = selected, onClick, className = "", children }: { selected: boolean; focusable?: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button role="radio" aria-checked={selected} tabIndex={focusable ? 0 : -1} onClick={onClick}
      className={`choice rounded-2xl border-[1.5px] border-line-strong bg-raised min-h-16 text-start hover:border-brand ${className}`}>
      {children}
    </button>
  );
}

const OCTANE_START = 5; // litres, a usual top-up

// km: the road picked, one way; null until it is known.
type StepProps = { trip: TripInput; update: Update; km: number | null };

// The trip as a stretch of road: the traveller's own vehicle moves closer to the destination with each answer.
function Progress({ step, trip }: { step: number; trip: TripInput }) {
  const t = useT(), at = ((step + 0.5) / QUESTIONS) * 100;
  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-13" aria-hidden="true">
        <div className="absolute inset-x-0 bottom-0 h-4 rounded-full bg-brand">
          <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-[repeating-linear-gradient(90deg,var(--go)_0_12px,transparent_12px_22px)]" />
        </div>
        <div className="absolute bottom-1.5 w-20 -translate-x-1/2 rtl:translate-x-1/2 transition-[inset-inline-start] duration-700 ease-in-out" style={{ insetInlineStart: `${at}%` }}>
          <VehiclePicture vehicle={trip.vehicle} className="w-full rtl:-scale-x-100" />
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-3 text-sm font-bold">
        <span className="min-w-0 truncate">{trip.from.name}</span>
        <span className="flex-none font-semibold text-muted">{t.questions.progress(step + 1, QUESTIONS)}</span>
        <span className="min-w-0 truncate">{trip.to.name}</span>
      </div>
    </div>
  );
}

const Heading = ({ title, hint }: { title: string; hint: string }) => (
  <div className="flex flex-col gap-1">
    <h1 className="font-display text-[32px] leading-9 font-extrabold tracking-tight text-balance m-0">{title}</h1>
    <p className="text-muted m-0"><Rich>{hint}</Rich></p>
  </div>
);

function WhoIsGoing({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.who;
  // A new head count re-suggests rooms; a room count chosen earlier would no longer fit.
  const setPeople = (n: number) => update({ travellers: n, rooms: null });
  return (
    <section className="flex flex-1 flex-col gap-4">
      <Heading title={q.title} hint={q.hint} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {QUICK_TRAVELLERS.map((n) => (
          <button key={n} aria-pressed={trip.travellers === n} onClick={() => setPeople(n)}
            className="choice min-h-14 rounded-2xl border-[1.5px] border-line-strong bg-raised px-2 text-[15px] font-bold hover:border-brand">{q.group(n)}</button>
        ))}
      </div>
      {/* On a wide screen the card takes the height left over, with the group drawn in it; a phone has the 3D road above. */}
      <div className="flex flex-col overflow-hidden rounded-3xl bg-surface lg:flex-1">
        <div className="px-5 py-3">
          <Stepper label={q.travellers} sub={trip.travellers === 1 ? q.alone : q.split(trip.travellers)} value={trip.travellers}
            min={LIMITS.travellers.min} max={LIMITS.travellers.max} onChange={setPeople} />
        </div>
        <div className="relative hidden min-h-36 flex-1 overflow-hidden lg:block"><GroupPicture people={trip.travellers} vehicle={trip.vehicle} /></div>
      </div>
    </section>
  );
}

// Prices the traveller enters where we hold none (hasLocalData false): fuel on the drive question, hotel and food
// on the stay question, all three in the result's fine-tune (OwnPrices).
// ours: the price we hold for this fuel, if any. It is used until the traveller types their own, and again when they clear it.
export function FuelPriceField({ trip, update, ours }: { trip: TripInput; update: Update; ours?: number }) {
  const t = useT(), q = t.questions.drive;
  return <NumberField key={trip.fuel} label={q.fuelPrice} sub={ours != null ? (hasLocalData(trip.country) ? q.fuelPriceOurs : q.fuelPriceAverage)(t.perLitre(t.rs(ours))) : q.fuelPriceSub(unitOf(trip.fuel))} usual={ours} prefix={hasLocalData(trip.country) ? t.result.currency : currencyOf(trip.country)} value={trip.fuelPrice}
    min={LIMITS.fuelPrice.min} max={LIMITS.fuelPrice.max} onCommit={(n) => update({ fuelPrice: n })} />;
}

export function FoodPriceField({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.eat;
  return <NumberField label={q.own} sub={q.ownSub} prefix={hasLocalData(trip.country) ? t.result.currency : currencyOf(trip.country)} value={trip.food}
    min={LIMITS.food.min} max={LIMITS.food.max} onCommit={(n) => update({ food: n })} />;
}

export function RentField({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.drive;
  return <NumberField label={q.rent} sub={trip.rent == null ? q.rentNeeded : q.rentSub} prefix={hasLocalData(trip.country) ? t.result.currency : currencyOf(trip.country)} value={trip.rent}
    min={LIMITS.rent.min} max={LIMITS.rent.max} onCommit={(n) => update({ rent: n })} />;
}

const HotelPrice = ({ trip, update }: { trip: TripInput; update: Update }) => {
  const q = useT().questions.stay;
  return <NumberField label={q.hotel} sub={q.hotelSub} prefix={currencyOf(trip.country)} value={trip.roomRate}
    min={LIMITS.roomRate.min} max={LIMITS.roomRate.max} onCommit={(n) => update({ roomRate: n })} />;
};

function StayPriceFields({ trip, update }: { trip: TripInput; update: Update }) {
  return (
    <>
      {trip.nights > 0 && trip.stay === "hotel" && <HotelPrice trip={trip} update={update} />}
      <FoodPriceField trip={trip} update={update} />
    </>
  );
}

export function OwnPrices({ trip, update, ourFuel }: { trip: TripInput; update: Update; ourFuel?: number }) {
  return <><FuelPriceField trip={trip} update={update} ours={ourFuel} /><StayPriceFields trip={trip} update={update} /></>;
}

// A car's average fits the usual slider; the traveller's own vehicle may be anything.
export const averageMax = (trip: TripInput) => (trip.vehicle === "other" ? LIMITS.mileage.max : Math.max(LIMITS.mileageSlider.max, trip.mileage));

// The answers each question needs before "Next": only the typed prices, where we hold none. Nobody can know a rent but the traveller.
const answered = (step: number, trip: TripInput, prices: FuelPrice[]) =>
  step === 1 ? !trip.rental || trip.rent != null :
  step === 2 ? (holdsFuelPrice(trip.country, trip.fuel) || trip.fuelPrice != null || prices.some((p) => p.fuel === trip.fuel)) && (!trip.octane || trip.octanePrice != null)
    : step === 3 ? hasLocalData(trip.country) || trip.stay === "own" || trip.nights === 0 || trip.roomRate != null
      : step !== 4 || hasLocalData(trip.country) || trip.food != null || trip.meals === "none";

// prices: ours for the trip's country (useFuelPrices).
export const allAnswered = (trip: TripInput, prices: FuelPrice[]) => Array.from({ length: QUESTIONS }, (_, i) => answered(i, trip, prices)).every(Boolean);

// "Next" waits for this box, so it must not open out of sight under the buttons.
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "center" });

function TheVehicle({ trip, update }: StepProps) {
  const t = useT(), q = t.questions.drive;
  const vehicle = VEHICLES.find((v) => v.id === trip.vehicle) ?? VEHICLES[0];
  const local = hasLocalData(trip.country), other = trip.vehicle === "other";
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title} hint={q.hint} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={q.vehicle} onKeyDown={radioKeys}>
        {VEHICLES.map((v) => (
          <OptionCard key={v.id} selected={trip.vehicle === v.id} onClick={() => update({ vehicle: v.id, model: null, mileage: v.mileage, fuel: v.fuel })} className={`p-3 flex flex-col gap-0.5 ${v.id === "other" ? "col-span-2" : ""}`}>
            {v.id !== "other" && <VehiclePicture vehicle={v.id} />}
            <span className="font-semibold">{t.vehicles[v.id].name}</span>
            <span className="text-sm text-muted">{t.vehicles[v.id].examples}</span>
            {v.id !== "other" && <span className="text-sm tabular">{q.spec(t.kmPerL(v.mileage), t.fuels[v.fuel], v.tollClass === "wagon")}</span>}
          </OptionCard>
        ))}
      </div>
      {other ? (
        <div className="rounded-3xl bg-surface p-5 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">{q.name}</span>
            <input type="text" value={trip.model ?? ""} maxLength={LIMITS.vehicleName.max} placeholder={q.namePlaceholder} autoComplete="off"
              className="min-h-12 rounded-xl border-[1.5px] border-line-strong bg-raised px-3 text-[17px]"
              onChange={(e) => update({ model: e.target.value || null })} />
          </label>
          {local && <p className="m-0 text-sm text-muted">{q.tollNote}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="font-semibold">{q.model}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={q.model}>
            {MODELS.filter((m) => m.vehicle === trip.vehicle).map((m) => {
              const on = trip.model === m.id;
              // Tapping it again goes back to the type's usual figures.
              return (
                <Chip key={m.id} selected={on} onClick={() => update(on ? { model: null, mileage: vehicle.mileage, fuel: vehicle.fuel } : { model: m.id, mileage: m.mileage, fuel: m.fuel })}>
                  {t.models[m.id]}
                </Chip>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <span className="font-semibold">{q.whose}</span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={q.whose} onKeyDown={radioKeys}>
          <OptionCard selected={!trip.rental} onClick={() => update({ rental: false, rent: null })} className="p-3 flex flex-col gap-0.5">
            <span className="font-semibold">{q.own}</span>
            <span className="text-sm text-muted">{q.ownSub}</span>
          </OptionCard>
          <OptionCard selected={trip.rental} onClick={() => update({ rental: true })} className="p-3 flex flex-col gap-0.5">
            <span className="font-semibold">{q.rental}</span>
            <span className="text-sm text-muted">{q.rentalSub}</span>
          </OptionCard>
        </div>
      </div>
      {trip.rental && <div ref={trip.rent == null ? intoView : undefined} className="rounded-3xl bg-surface p-5"><RentField trip={trip} update={update} /></div>}
    </section>
  );
}

// Starts from the vehicle's usual fuel and average. A petrol car can take some hi-octane too: those litres at their
// own price, the rest of the trip on petrol.
function TheFuel({ trip, update, km }: StepProps) {
  const t = useT(), q = t.questions.drive, m = t.questions.fill;
  const vehicle = VEHICLES.find((v) => v.id === trip.vehicle) ?? VEHICLES[0];
  const local = hasLocalData(trip.country);
  const prices = useFuelPrices(trip.country);
  const priceOf = (f: string) => prices.find((p) => p.fuel === f);
  const ours = priceOf(trip.fuel);
  const chosen = trip.fuelPrice != null ? { price: trip.fuelPrice } : ours;
  const [mixing, setMixing] = useState(trip.octane > 0); // stays open while its boxes are empty
  // Electric averages are per kWh, a different scale: moving to or from it starts again from a usual figure.
  const setFuel = (fuel: FuelType) => { setMixing(false); update({ fuel, octane: 0, octanePrice: null, ...((fuel === "electric") !== (trip.fuel === "electric") &&
    { mileage: fuel === "electric" ? ELECTRIC_AVERAGE : (modelOf(trip) ?? vehicle).mileage }) }); };
  const mix = (on: boolean) => { if (on === mixing) return; setMixing(on); update({ octane: on ? OCTANE_START : 0, octanePrice: null }); };
  const drive = km == null ? null : km * (trip.trip === "return" ? 2 : 1), units = drive == null ? 0 : drive / trip.mileage;
  const unit = unitOf(trip.fuel), octane = octaneIn(trip, units), money = local ? t.result.currency : currencyOf(trip.country);
  return (
    <section className="flex flex-col gap-4">
      <Heading title={m.title} hint={m.hint} />
      {/* What the choice means in money, at once: the figure the whole trip turns on. */}
      {drive != null && chosen && (
        <FuelPump small label={q.pump(fuelName(t, trip, octane))} amount={t.rs(Math.round(fuelCost(trip, units, chosen.price)))}
          rows={[[t.km(Math.round(drive)), ""], octane ? [fuelMix(t, units, octane, trip.octanePrice!, chosen.price), ""] : [t.litres(Math.round(units), unit), ""], ...(octane ? [] : [[t.rs(chosen.price), ""] as [string, string]])]}>
          {trip.fuelPrice != null || !ours ? q.beforeTolls
            : ours.average ? <>{t.cost.fuelAverage(dateLabel(t, ours.effectiveFrom))}<FuelCredit fuel={ours} /></>
              : q.priceFrom(named(t, ours.source), dateLabel(t, ours.effectiveFrom))}
        </FuelPump>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label={q.fuel}>
        {FUELS.map((f) => (
          <Chip key={f} selected={trip.fuel === f} onClick={() => setFuel(f)}>
            {t.fuels[f]}{priceOf(f) && <span className="font-normal tabular">{t.listSep}{t.perLitre(t.rs(priceOf(f)!.price))}</span>}
          </Chip>
        ))}
      </div>
      {trip.fuel === "petrol" && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={m.title} onKeyDown={radioKeys}>
          <OptionCard selected={!mixing} onClick={() => mix(false)} className="p-3 flex flex-col gap-0.5">
            <span className="font-semibold">{m.only}</span>
            <span className="text-sm text-muted">{m.onlySub}</span>
          </OptionCard>
          <OptionCard selected={mixing} onClick={() => mix(true)} className="p-3 flex flex-col gap-0.5">
            <span className="font-semibold">{m.mix}</span>
            <span className="text-sm text-muted">{m.mixSub}</span>
          </OptionCard>
        </div>
      )}
      {trip.fuel === "petrol" && mixing && (
        <div className="flex flex-col gap-4 rounded-3xl bg-surface p-5">
          <NumberField label={m.litres} sub={drive != null && trip.octane > units ? m.tooMuch(t.litres(Math.round(units), "L")) : m.litresSub} value={trip.octane || null}
            min={LIMITS.octane.min} max={LIMITS.octane.max} onCommit={(n) => update({ octane: n ?? 0 })} />
          <NumberField label={m.price} sub={m.priceSub} prefix={money} value={trip.octanePrice}
            min={LIMITS.fuelPrice.min} max={LIMITS.fuelPrice.max} onCommit={(n) => update({ octanePrice: n })} />
        </div>
      )}
      <div className="flex flex-col gap-4 rounded-3xl bg-surface p-5">
        <Slider key={trip.fuel} label={q.average} sub={mileageHint(t, trip)} value={trip.mileage} min={LIMITS.mileage.min} max={averageMax(trip)} step={LIMITS.mileage.step}
          format={(n) => t.kmPerL(n, unit)} onChange={(n) => update({ mileage: n })} />
        <FuelPriceField trip={trip} update={update} ours={ours?.price} />
      </div>
    </section>
  );
}

function TheStay({ trip, update }: StepProps) {
  const t = useT(), q = t.questions.stay;
  const staying = trip.nights > 0, hotel = staying && trip.stay === "hotel", local = hasLocalData(trip.country);
  // Coming from a day trip, the usual two nights again.
  const sleep = (stay: TripInput["stay"]) => update({ stay, nights: trip.nights || DEFAULT_TRIP.nights });
  const places = [
    { id: "hotel", icon: "stay", on: hotel, pick: () => sleep("hotel") },
    { id: "own", icon: "home", on: staying && !hotel, pick: () => sleep("own") },
    { id: "day", icon: "sun", on: !staying, pick: () => update({ nights: 0, stay: "hotel" }) },
  ] as const;
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title(trip.to.name)} hint={q.hint} />
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={q.where} onKeyDown={radioKeys}>
        {places.map((p) => (
          <OptionCard key={p.id} selected={p.on} onClick={p.pick} className="flex items-center gap-4 px-4 py-3">
            <Icon name={p.icon} size={28} />
            <span className="flex flex-col"><span className="font-bold">{q.places[p.id].name}</span><span className="text-sm text-muted">{q.places[p.id].sub}</span></span>
          </OptionCard>
        ))}
      </div>
      {staying && (
        <div className="rounded-3xl bg-surface px-5 py-2">
          <Stepper label={q.nights} sub={t.days(trip.nights + 1)} value={trip.nights} min={1} max={LIMITS.nights.max} onChange={(n) => update({ nights: n })} />
        </div>
      )}
      {hotel && (local ? (
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={q.style} onKeyDown={radioKeys}>
          {(Object.keys(STYLES) as StyleId[]).map((k) => (
            <OptionCard key={k} selected={trip.style === k} onClick={() => update({ style: k, roomRate: null })} className="p-3 flex flex-col gap-0.5">
              <span className="font-semibold">{t.styles[k]}</span>
              <span className="text-xs text-muted tabular">{q.roomNight(t.rs(STYLES[k].roomPerNight))}</span>
            </OptionCard>
          ))}
        </div>
      ) : <div className="rounded-3xl bg-surface p-5"><HotelPrice trip={trip} update={update} /></div>)}
    </section>
  );
}

function TheFood({ trip, update }: StepProps) {
  const t = useT(), q = t.questions.eat;
  const local = hasLocalData(trip.country), [picks, setPicks] = useState(0); // a card chosen empties the typed budget
  const now: Meals = trip.meals ?? trip.style, typed = trip.food != null;
  // Abroad we hold no food prices: nothing to pay, or the traveller's own figure.
  const ways: [Meals, number][] = [["none", 0], ...(local ? ([["home", HOME_FOOD_PER_DAY], ["eco", STYLES.eco.foodPerPersonDay], ["std", STYLES.std.foodPerPersonDay], ["cmf", STYLES.cmf.foodPerPersonDay]] as [Meals, number][]) : [])];
  const chosen = typed ? null : ways.find(([id]) => id === now)?.[0];
  const pick = (meals: Meals) => { update({ meals, food: null }); setPicks((n) => n + 1); };
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title} hint={local ? q.hint : q.hintOwn} />
        <div className="flex flex-col gap-2" role="radiogroup" aria-label={q.title} onKeyDown={radioKeys}>
          {ways.map(([id, rate], i) => (
            <OptionCard key={id} selected={chosen === id} focusable={chosen ? chosen === id : i === 0} onClick={() => pick(id)} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="flex flex-col"><span className="font-bold">{q.ways[id].name}</span><span className="text-sm text-muted">{q.ways[id].sub}</span></span>
              <span className="flex-none text-sm font-bold tabular">{t.rs(rate)}</span>
            </OptionCard>
          ))}
        </div>
      <div className="rounded-3xl bg-surface p-5"><FoodPriceField key={picks} trip={trip} update={update} /></div>
    </section>
  );
}

// When they go: summer hill hotel rates and winter pass closures. Optional; "not sure" changes nothing.
// flat: inside another card (the result's fine-tune), without its own border.
export function MonthPicker({ trip, update, flat }: { trip: TripInput; update: Update; flat?: boolean }) {
  const t = useT(), q = t.questions.stay;
  const name = (m: number) => new Date(2026, m - 1, 1).toLocaleDateString(t.dateLocale, { month: "long" });
  return (
    <label className={`flex flex-col gap-2 ${flat ? "" : "rounded-3xl bg-surface p-5"}`}>
      <span className="font-semibold">{q.month}</span>
      <span className="text-sm text-muted">{q.monthHint}</span>
      <select value={trip.month ?? ""} onChange={(e) => update({ month: e.target.value ? Number(e.target.value) : null })}
        className="min-h-11 rounded-xl border-[1.5px] border-line-strong bg-raised px-3 font-semibold">
        <option value="">{q.monthUnsure}</option>
        {MONTHS.map((m) => <option key={m} value={m}>{name(m)}</option>)}
      </select>
    </label>
  );
}

const STEPS = [WhoIsGoing, TheVehicle, TheFuel, TheStay, TheFood];

export function Questions({ step, trip, km, update, next, back, skip, editing }: {
  km: number | null; step: number; trip: TripInput; update: Update; next: () => void; back: () => void; skip: () => void; editing: boolean;
}) {
  const t = useT(), q = t.questions;
  const locale = useLocale(), Step = STEPS[step];
  // Which way the question comes in: forwards from ahead, back from behind.
  const [seen, setSeen] = useState({ step, way: 1 });
  if (seen.step !== step) setSeen({ step, way: step > seen.step ? 1 : -1 });
  const { way } = seen;
  const prices = useFuelPrices(trip.country);
  const last = step === QUESTIONS - 1;
  return (
    <div className="flex flex-1 flex-col gap-7">
      <Progress step={step} trip={trip} />
      <div className="drive-in flex flex-1 flex-col" style={{ "--way": dirOf(locale) === "rtl" ? -way : way } as CSSProperties} key={step}>
        <Step trip={trip} update={update} km={km} />
      </div>
      {/* Always in reach, however long the question is. */}
      <div className="sticky bottom-0 z-10 -mx-5 border-t border-line bg-raised px-5 py-4 sm:-mx-10 sm:px-10">
        <div className="flex items-center justify-between gap-2 max-[360px]:[&_button]:px-4 max-[360px]:[&_button]:text-base">
          <Button variant="quiet" icon="back" onClick={back} >{q.back}</Button>
          {/* Changing one answer of a result goes straight back to it. */}
          {editing ? <Button size="lg" onClick={skip} disabled={!allAnswered(trip, prices)}>{q.update}</Button>
            : <Button size="lg" onClick={next} disabled={!answered(step, trip, prices)}>{last ? q.show : q.next}</Button>}
        </div>
      </div>
    </div>
  );
}
