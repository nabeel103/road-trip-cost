"use client";
// Three questions, ordered by what moves the total most and what people know offhand:
// 1. who is going (food, each person's share)  2. the drive (vehicle and return: fuel and tolls)
// 3. the stay (nights, rooms, hotel and food level: usually the biggest cost).
// Every answer starts filled in, so "Next" alone always works.
import { useEffect, useState, type ReactNode } from "react";
import { VEHICLES, FUELS, LIMITS, STYLES, QUICK_TRAVELLERS, QUICK_NIGHTS, HIRE_PER_DAY, MONTHS, currencyOf, hasLocalData, suggestedRooms, type FuelPrice, type StyleId } from "@/lib/data.ts";
import type { TripInput } from "@/lib/input.ts";
import { useT } from "@/i18n/I18n.tsx";
import { Button, Chip, Icon, NumberField, Slider, Stepper, radioKeys } from "./ui";
import { dateLabel, mileageHint } from "./format";
import { QUESTIONS } from "./useTrip";

type Update = (p: Partial<TripInput>) => void;

// Today's prices from the same data the estimate uses. Loaded once per visit; without them the buttons still work.
let fuelRequest: Promise<FuelPrice[]> | null = null;
function useFuelPrices() {
  const [prices, setPrices] = useState<FuelPrice[]>([]);
  useEffect(() => {
    fuelRequest ??= fetch("/api/fuel")
      .then((r) => r.json())
      .then((d) => (Array.isArray(d?.fuel) ? d.fuel : []))
      .catch(() => { fuelRequest = null; return []; }); // try again next time the question opens
    let live = true;
    fuelRequest.then((p) => { if (live) setPrices(p); });
    return () => { live = false; };
  }, []);
  return prices;
}

function OptionCard({ selected, onClick, className = "", children }: { selected: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button role="radio" aria-checked={selected} tabIndex={selected ? 0 : -1} onClick={onClick}
      className={`rounded-2xl border-[1.5px] min-h-16 text-start transition ${selected ? "border-brand bg-brand-soft" : "border-line-strong bg-raised hover:border-brand"} ${className}`}>
      {children}
    </button>
  );
}

function Progress({ step }: { step: number }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted">{step === QUESTIONS - 1 ? t.questions.last : t.questions.progress(step + 1, QUESTIONS)}</span>
      <div className="flex gap-1.5">
        {Array.from({ length: QUESTIONS }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded ${i <= step ? "bg-brand" : "bg-sunken"}`} />)}
      </div>
    </div>
  );
}

const Heading = ({ title, hint }: { title: string; hint: string }) => (
  <div className="flex flex-col gap-1">
    <h2 className="font-display text-2xl font-semibold m-0">{title}</h2>
    <p className="text-muted m-0">{hint}</p>
  </div>
);

function WhoIsGoing({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.who;
  // A new head count re-suggests rooms; a room count chosen earlier would no longer fit.
  const setPeople = (n: number) => update({ travellers: n, rooms: null });
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title} hint={q.hint} />
      <div className="rounded-2xl bg-raised border border-line px-4">
        <Stepper label={q.travellers} sub={trip.travellers === 1 ? q.alone : q.split(trip.travellers)} value={trip.travellers}
          min={LIMITS.travellers.min} max={LIMITS.travellers.max} onChange={setPeople} />
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK_TRAVELLERS.map((n) => <Chip key={n} selected={trip.travellers === n} onClick={() => setPeople(n)}>{q.group(n)}</Chip>)}
      </div>
    </section>
  );
}

// Prices the traveller enters where we hold none (hasLocalData false): fuel on the drive question, hotel and food
// on the stay question, all three in the result's fine-tune (OwnPrices).
function FuelPriceField({ trip, update }: { trip: TripInput; update: Update }) {
  const q = useT().questions.drive;
  return <NumberField label={q.fuelPrice} sub={q.fuelPriceSub} prefix={currencyOf(trip.country)} value={trip.fuelPrice}
    min={LIMITS.fuelPrice.min} max={LIMITS.fuelPrice.max} onCommit={(n) => update({ fuelPrice: n })} />;
}

function StayPriceFields({ trip, update }: { trip: TripInput; update: Update }) {
  const q = useT().questions.stay, cur = currencyOf(trip.country);
  return (
    <>
      {trip.nights > 0 && <NumberField label={q.hotel} sub={q.hotelSub} prefix={cur} value={trip.roomRate}
        min={LIMITS.roomRate.min} max={LIMITS.roomRate.max} onCommit={(n) => update({ roomRate: n })} />}
      <NumberField label={q.food} sub={q.foodSub} prefix={cur} value={trip.food}
        min={LIMITS.food.min} max={LIMITS.food.max} onCommit={(n) => update({ food: n })} />
    </>
  );
}

export function OwnPrices({ trip, update }: { trip: TripInput; update: Update }) {
  return <><FuelPriceField trip={trip} update={update} /><StayPriceFields trip={trip} update={update} /></>;
}

// The answers each question needs before "Next": only the typed prices, where we hold none.
const answered = (step: number, trip: TripInput) =>
  hasLocalData(trip.country) || (step === 1 ? trip.fuelPrice != null : step === 2 ? trip.food != null && (trip.nights === 0 || trip.roomRate != null) : true);

export const allAnswered = (trip: TripInput) => Array.from({ length: QUESTIONS }, (_, i) => answered(i, trip)).every(Boolean);

function TheDrive({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.drive;
  const vehicle = VEHICLES.find((v) => v.id === trip.vehicle) ?? VEHICLES[0];
  const local = hasLocalData(trip.country);
  const fetched = useFuelPrices();
  const prices = local ? fetched : []; // our fuel prices are the home country's
  const priceOf = (f: string) => prices.find((p) => p.fuel === f);
  const chosen = local ? priceOf(trip.fuel) : trip.fuelPrice != null ? { price: trip.fuelPrice, source: null, effectiveFrom: "" } : undefined;
  // Fuel, average and hire have usual values, so they stay folded; open when the traveller has to, or did, set them.
  const [more, setMore] = useState(trip.vehicle === "other" || trip.hire);
  const [per100Before, per100After] = q.per100(t.kmPerL(trip.mileage));
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title} hint={q.hint} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={q.vehicle} onKeyDown={radioKeys}>
        {VEHICLES.map((v) => (
          <OptionCard key={v.id} selected={trip.vehicle === v.id} onClick={() => { update({ vehicle: v.id, mileage: v.mileage, fuel: v.fuel }); if (v.id === "other") setMore(true); }} className="p-3 flex flex-col gap-0.5">
            <span className="font-semibold">{t.vehicles[v.id].name}</span>
            <span className="text-sm text-muted">{t.vehicles[v.id].examples}</span>
            {v.id !== "other" && <span className="text-sm tabular">{q.spec(t.kmPerL(v.mileage), t.fuels[v.fuel], v.tollClass === "wagon")}</span>}
          </OptionCard>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={q.journey} onKeyDown={radioKeys}>
        <OptionCard selected={trip.trip === "return"} onClick={() => update({ trip: "return" })} className="p-3 flex flex-col gap-0.5">
          <span className="font-semibold">{q.return}</span>
          <span className="text-sm text-muted">{q.returnSub}</span>
        </OptionCard>
        <OptionCard selected={trip.trip === "oneway"} onClick={() => update({ trip: "oneway" })} className="p-3 flex flex-col gap-0.5">
          <span className="font-semibold">{q.oneway}</span>
          <span className="text-sm text-muted">{q.onewaySub}</span>
        </OptionCard>
      </div>
      {/* Needed where we hold no fuel price, so never folded away. */}
      {!local && <div className="rounded-2xl bg-raised border border-line p-4"><FuelPriceField trip={trip} update={update} /></div>}
      <details className="group rounded-2xl bg-raised border border-line" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block font-semibold">{local ? q.adjust : q.adjustFuel}</span>
            <span className="block text-sm text-muted">{[t.fuels[trip.fuel], t.kmPerL(trip.mileage), local && (trip.hire ? q.hire : q.own)].filter(Boolean).join(t.listSep)}</span>
          </span>
          <span className="transition group-open:rotate-180"><Icon name="down" /></span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-line p-4">
          {/* Hire rates are known only where we hold local figures. */}
          {local && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={q.whose} onKeyDown={radioKeys}>
              <OptionCard selected={!trip.hire} onClick={() => update({ hire: false })} className="p-3 flex flex-col gap-0.5">
                <span className="font-semibold">{q.own}</span>
                <span className="text-sm text-muted">{q.ownSub}</span>
              </OptionCard>
              <OptionCard selected={trip.hire} onClick={() => update({ hire: true })} className="p-3 flex flex-col gap-0.5">
                <span className="font-semibold">{q.hire}</span>
                <span className="text-sm text-muted tabular">{q.hireSub(t.rs(HIRE_PER_DAY[vehicle.id]))}</span>
              </OptionCard>
            </div>
          )}
          {/* Vehicle picks set these to its usual values; the traveller can then match their own. */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="font-semibold">{q.fuel}</span>
              <div className="flex gap-2" role="group" aria-label={q.fuel}>
                {FUELS.map((f) => (
                  <Chip key={f} selected={trip.fuel === f} onClick={() => update({ fuel: f })}>
                    {t.fuels[f]}{priceOf(f) && <span className="font-normal tabular">{t.listSep}{t.perLitre(t.rs(priceOf(f)!.price))}</span>}
                  </Chip>
                ))}
              </div>
            </div>
            <Slider label={q.average} sub={mileageHint(t, vehicle)} value={trip.mileage} min={LIMITS.mileage.min} max={LIMITS.mileage.max} step={LIMITS.mileage.step}
              format={t.kmPerL} onChange={(n) => update({ mileage: n })} />
            {chosen && (
              <p className="text-sm text-muted m-0">
                {per100Before}<span className="font-semibold text-ink tabular">{t.rs((100 / trip.mileage) * chosen.price)}</span>{per100After}
                {chosen.source && <>{" "}{q.priceFrom(chosen.source, dateLabel(t, chosen.effectiveFrom))}</>}
              </p>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}

function TheStay({ trip, update }: { trip: TripInput; update: Update }) {
  const t = useT(), q = t.questions.stay;
  const suggested = suggestedRooms(trip.travellers);
  const rooms = trip.rooms ?? suggested;
  const staying = trip.nights > 0;
  const local = hasLocalData(trip.country);
  return (
    <section className="flex flex-col gap-4">
      <Heading title={q.title} hint={q.hint} />
      <div className="rounded-2xl bg-raised border border-line px-4 divide-y divide-line">
        <Stepper label={q.nights} sub={staying ? q.foodDays(t.days(trip.nights + 1)) : q.dayTrip} value={trip.nights}
          min={LIMITS.nights.min} max={LIMITS.nights.max} onChange={(n) => update({ nights: n })} />
        {staying && (
          <Stepper label={q.rooms} sub={rooms === suggested ? q.suggested(t.people(trip.travellers)) : q.wouldSuggest(suggested)}
            value={rooms} min={LIMITS.rooms.min} max={trip.travellers} onChange={(n) => update({ rooms: n === suggested ? null : n })} />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK_NIGHTS.map((n) => <Chip key={n} selected={trip.nights === n} onClick={() => update({ nights: n })}>{q.quick(n)}</Chip>)}
      </div>
      {local && <MonthPicker trip={trip} update={update} />}

      <h3 className="text-lg font-semibold mt-2 mb-0">{q.styleTitle(staying)}</h3>
      {local ? (
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={q.style} onKeyDown={radioKeys}>
          {(Object.keys(STYLES) as StyleId[]).map((k) => (
            <OptionCard key={k} selected={trip.style === k} onClick={() => update({ style: k, roomRate: null })} className="p-3 flex flex-col gap-0.5">
              <span className="font-semibold">{t.styles[k]}</span>
              {staying && <span className="text-xs text-muted tabular">{q.roomNight(t.rs(STYLES[k].roomPerNight))}</span>}
              <span className="text-xs text-muted tabular">{q.foodDay(t.rs(STYLES[k].foodPerPersonDay))}</span>
            </OptionCard>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-raised border border-line p-4 flex flex-col gap-3">
          <p className="text-sm text-muted m-0">{q.ownPrices}</p>
          <StayPriceFields trip={trip} update={update} />
        </div>
      )}
    </section>
  );
}

// When they go: summer hill hotel rates and winter pass closures. Optional; "not sure" changes nothing.
// flat: inside another card (the result's fine-tune), without its own border.
export function MonthPicker({ trip, update, flat }: { trip: TripInput; update: Update; flat?: boolean }) {
  const t = useT(), q = t.questions.stay;
  const name = (m: number) => new Date(2026, m - 1, 1).toLocaleDateString(t.dateLocale, { month: "long" });
  return (
    <label className={`flex flex-col gap-2 ${flat ? "" : "rounded-2xl bg-raised border border-line p-4"}`}>
      <span className="font-semibold">{q.month}</span>
      <span className="text-sm text-muted">{q.monthHint}</span>
      <select value={trip.month ?? ""} onChange={(e) => update({ month: e.target.value ? Number(e.target.value) : null })}
        className="min-h-11 rounded-xl border-[1.5px] border-line-strong bg-surface px-3 font-semibold">
        <option value="">{q.monthUnsure}</option>
        {MONTHS.map((m) => <option key={m} value={m}>{name(m)}</option>)}
      </select>
    </label>
  );
}

const STEPS = [WhoIsGoing, TheDrive, TheStay];

export function Questions({ step, trip, update, next, back, skip, editing }: {
  step: number; trip: TripInput; update: Update; next: () => void; back: () => void; skip: () => void; editing: boolean;
}) {
  const t = useT(), q = t.questions;
  const Step = STEPS[step];
  const last = step === QUESTIONS - 1;
  return (
    <div>
      <div className="enter w-full flex flex-col gap-6" key={step}>
        <Progress step={step} />
        <Step trip={trip} update={update} />
        <div className="flex flex-wrap justify-between items-center gap-3">
          <Button variant="quiet" icon="back" onClick={back}>{q.back}</Button>
          <div className="flex flex-wrap gap-2">
            {editing ? (
              // Changing one answer of a result: straight back to it, the other questions only if wanted.
              <>
                {!last && <Button variant="secondary" onClick={next} disabled={!answered(step, trip)}>{q.next}</Button>}
                <Button onClick={skip} disabled={!allAnswered(trip)}>{q.update}</Button>
              </>
            ) : (
              <>
                {/* Typical answers include our prices, so they exist only where we hold them. */}
                {!last && hasLocalData(trip.country) && <Button variant="secondary" onClick={skip}>{q.skip}</Button>}
                <Button onClick={next} disabled={!answered(step, trip)}>{last ? q.show : q.next}</Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
