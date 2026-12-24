"use client";
import { useMemo, useState } from "react";
import { VEHICLES, LIMITS, holdsFuelPrice, unitOf, FUEL_STALE_DAYS, SEASONAL_PASSES, currencyOf, daysSince, hasLocalData, suggestedRooms } from "@/lib/data.ts";
import { closedPasses, tripStops } from "@/lib/trip.ts";
import { groupTolls, tollsIncomplete } from "@/lib/tolls.ts";
import { waysToSave, type Saving } from "@/lib/savings.ts";
import type { TripInput } from "@/lib/input.ts";
import type { RouteOption, TripPlan } from "@/lib/trip.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { BreakdownBar, Button, CostRow, Icon, Notice, NumberField, Slider, Stepper, TotalCard, TrustBadge, radioKeys } from "./ui";
import { RouteMap } from "./RouteMap";
import { FuelPriceField, averageMax, MonthPicker, OwnPrices } from "./Questions";
import { track } from "./track";
import { costDetail, costLabel, costSource, dateLabel, mileageHint, roadLabel, routeLabel, savingText, tollDetail, tollName, vehicleLabel } from "./format";

const TOP_COSTS = 3;
type Edit = (p: Partial<TripInput>, o?: { save?: boolean }) => void;

function RoutePicker({ options, pick, setPick }: { options: RouteOption[]; pick: number; setPick: (i: number) => void }) {
  const t = useT(), r = t.result;
  // A total with tolls missing isn't comparable, so it can't be called cheapest.
  const complete = options.filter((o) => !tollsIncomplete(o.tolls));
  const cheapestTotal = Math.min(...complete.map((o) => o.result.total));
  const fastestMinutes = Math.min(...options.map((o) => o.minutes));
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold m-0">{r.chooseRoad}</h2>
      <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]" role="radiogroup" aria-label={r.route} onKeyDown={radioKeys}>
        {options.map((o, i) => {
          const incomplete = tollsIncomplete(o.tolls);
          const tags = [o.minutes === fastestMinutes && r.fastest, complete.length > 1 && !incomplete && o.result.total === cheapestTotal && r.cheapest].filter(Boolean);
          return (
            <button key={`${o.road}-${i}`} role="radio" aria-checked={i === pick} tabIndex={i === pick ? 0 : -1} onClick={() => setPick(i)}
              className={`text-start rounded-2xl border-[1.5px] p-4 flex flex-col gap-1 transition ${i === pick ? "border-brand bg-brand-soft" : "border-line-strong bg-raised hover:border-brand"}`}>
              <span className="font-semibold">{roadLabel(t, o.road, o.roadName)}</span>
              <span className="text-sm text-muted tabular">{[t.rs(o.result.total), r.eachWay(t.duration(o.minutes)), ...tags].join(t.listSep)}</span>
              {incomplete && <span className="text-xs font-medium text-saffron-ink">{r.incomplete}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function useShare(title: string, text: string) {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    share: async () => {
      track("Share");
      const url = location.href;
      if (navigator.share) {
        try { await navigator.share({ title, text: `${text} ${url}`, url }); return; } catch { /* cancelled: fall through to WhatsApp */ }
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    },
    copy: async () => {
      await navigator.clipboard.writeText(location.href);
      track("Copy link");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    },
  };
}

// Different for every trip, priced with the real maths, applied with one tap (Hooked: a variable reward).
function WaysToSave({ plan, pick, setPick, trip, edit }: { plan: TripPlan; pick: number; setPick: (i: number) => void; trip: TripInput; edit: Edit }) {
  const t = useT();
  const tips = waysToSave(trip, plan.options, pick);
  // The last tip applied and how to reverse it. Offered while the trip still holds what the tip set.
  const [applied, setApplied] = useState<{ title: string; pick: number; patch: Partial<TripInput>; before: Partial<TripInput>; pickBefore: number } | null>(null);
  const holds = applied && pick === applied.pick && Object.entries(applied.patch).every(([k, v]) => trip[k as keyof TripInput] === v);
  if (!tips.length && !holds) return null;
  const apply = (s: Saving, title: string) => {
    track("Way to save", { kind: s.kind });
    const patch = s.kind === "route" ? {} : s.patch;
    setApplied({ title, patch, pick: s.kind === "route" ? s.pick : pick, pickBefore: pick,
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, trip[k as keyof TripInput]])) });
    if (s.kind === "route") setPick(s.pick); else edit(s.patch);
  };
  const undo = () => { if (!applied) return; if (applied.pickBefore !== pick) setPick(applied.pickBefore); else edit(applied.before); setApplied(null); };
  return (
    <section className="rounded-2xl border border-line bg-raised p-4 flex flex-col gap-2">
      <h2 className="text-lg font-semibold m-0">{t.result.waysToSave}</h2>
      <div role="status">
        {holds && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft ps-4 pe-1">
            <span className="text-sm font-medium">{t.result.applied(applied.title)}</span>
            <Button variant="quiet" onClick={undo}>{t.result.undo}</Button>
          </div>
        )}
      </div>
      {tips.map((s) => {
        const { title, detail } = savingText(t, s);
        return (
          <button key={s.kind} onClick={() => apply(s, title)}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border-[1.5px] border-line bg-surface px-4 py-3 text-start hover:border-brand transition">
            {/* Wraps under the title on phones instead of squeezing it to a word a line. */}
            <span className="font-semibold">{title}</span>
            <span className="text-sm font-semibold text-brand tabular">{detail}</span>
          </button>
        );
      })}
      {tips.length > 0 && <span className="text-xs text-muted">{t.result.applyHint}</span>}
    </section>
  );
}

// Winter-closed passes on this road: a warning for the month chosen, or their usual months when none is chosen.
function PassNotices({ passes, month }: { passes: string[]; month: number | null }) {
  const t = useT(), r = t.result;
  if (!passes.length) return null;
  const monthName = (m: number) => new Date(2026, m - 1, 1).toLocaleDateString(t.dateLocale, { month: "long" });
  const names = (ids: string[]) => ids.map((id) => t.passes[id as keyof typeof t.passes] ?? id).join(t.listSep);
  const closed = closedPasses(passes, month);
  if (month != null) return closed.length ? <Notice tone="danger" title={r.closedTitle}>{r.closedBody(names(closed), monthName(month))}</Notice> : null;
  return (
    <Notice tone="info" title={r.seasonalTitle}>
      {passes.map((id) => {
        const open = SEASONAL_PASSES.find((p) => p.id === id)!.openMonths;
        return r.seasonalBody(names([id]), monthName(open[0]), monthName(open[open.length - 1]));
      }).join(" ")}
    </Notice>
  );
}

// Families sharing a trip each pay for their own people. Only on this screen: it changes no figure.
function FamilySplit({ total, travellers }: { total: number; travellers: number }) {
  const t = useT(), r = t.result;
  const [sizes, setSizes] = useState<number[]>([]);
  if (travellers < 2) return null;
  if (!sizes.length) {
    return <Button variant="secondary" icon="plus" className="self-start" onClick={() => setSizes([Math.ceil(travellers / 2), Math.floor(travellers / 2)])}>{r.splitStart}</Button>;
  }
  const left = travellers - sizes.reduce((a, b) => a + b, 0);
  return (
    <div className="rounded-2xl bg-raised border border-line p-4 flex flex-col gap-3">
      <h2 className="text-lg font-semibold m-0">{r.splitTitle}</h2>
      <p className="text-sm text-muted m-0">{r.splitSub}</p>
      <div className="divide-y divide-line">
        {sizes.map((s, i) => (
          <Stepper key={i} label={r.family(i + 1)} sub={t.rs(Math.round((total * s) / travellers))} value={s} min={1} max={s + Math.max(left, 0)}
            onChange={(n) => setSizes(sizes.map((x, j) => (j === i ? n : x)))} />
        ))}
      </div>
      {left !== 0 && <p className="text-sm m-0 text-muted" role="status">{r.unassigned(left)}</p>}
      <div className="flex flex-wrap gap-2">
        {left > 0 && <Button variant="quiet" icon="plus" onClick={() => setSizes([...sizes, left])}>{r.addFamily}</Button>}
        {sizes.length > 1 && <Button variant="quiet" icon="minus" onClick={() => setSizes(sizes.slice(0, -1))}>{r.removeFamily}</Button>}
      </div>
    </div>
  );
}

export function Result({ plan, option, pick, setPick, trip, edit, editRoute, editAnswer }: {
  plan: TripPlan; option: RouteOption; pick: number; setPick: (i: number) => void; trip: TripInput;
  edit: Edit; editRoute: () => void; editAnswer: (step: number) => void;
}) {
  const t = useT(), r = t.result, locale = useLocale();
  const [showAll, setShowAll] = useState(false);
  const { result, tolls } = option;
  const vehicle = VEHICLES.find((v) => v.id === trip.vehicle)!;
  const suggested = suggestedRooms(trip.travellers);
  const route = routeLabel(t, trip);
  const routeLines = useMemo(() => plan.options.map((o) => o.line), [plan.options]);
  const legs = trip.trip === "return" ? 2 : 1;
  // Each answer in the summary and the question it belongs to.
  const answers: [string, number][] = [
    [t.people(trip.travellers), 0], [vehicleLabel(t, trip), 1],
    [legs === 2 ? t.questions.drive.return : t.questions.drive.oneway, 1], [t.nightsLabel(trip.nights), 2],
  ];
  const { share, copy, copied } = useShare(r.shareTitle, r.shareText(route, t.rs(result.total), t.rs(result.perPerson), trip.travellers));
  const lines = showAll ? result.lines : [...result.lines].sort((a, b) => b.amount - a.amount).slice(0, TOP_COSTS);
  const local = hasLocalData(trip.country);
  const tollNames = tolls.items.map((x) => tollName(t, x));
  const hotel = LIMITS.roomRateSlider;
  const unknownRoads = tolls.missing.filter((road) => !tolls.noFare.includes(road));
  const fuelStale = result.fuel != null && trip.fuelPrice == null && daysSince(result.fuel.effectiveFrom) > FUEL_STALE_DAYS;

  return (
    <div className="enter basis-full min-w-0 flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 className="font-display text-[32px] leading-[38px] font-semibold m-0">{route}</h1>
          <Button variant="secondary" icon="edit" onClick={editRoute}>{r.editRoute}</Button>
        </div>
        {/* The answers behind the total: each opens the question that sets it. */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={r.changeAnswers}>
          {answers.map(([text, step]) => (
            <button key={text} onClick={() => editAnswer(step)} aria-label={r.changeAnswer(text)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3 text-sm font-medium transition hover:border-brand">
              {text}<span className="text-muted"><Icon name="edit" size={14} /></span>
            </button>
          ))}
        </div>
      </div>

      {/* The answer first: the total, then the roads that change it, then the map. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <TotalCard total={result.total} range={result.range} perPerson={result.perPerson} travellers={trip.travellers}>
            <Button icon="share" onClick={share}>{r.share}</Button>
            <Button variant="secondary" icon="link" onClick={copy}>{copied ? r.copied : r.copy}</Button>
            <span className="basis-full text-xs text-muted">{r.saved}</span>
          </TotalCard>
          {plan.towns?.map((names, i) => names && (
            <Notice key={i} tone="warning" title={r.townTitle(plan.places[i])}>{r.townBody(names[locale])}</Notice>
          ))}
          {tolls.noRoadNames && <Notice tone="warning" title={r.noNamesTitle}>{r.noNamesBody}</Notice>}
          {unknownRoads.length > 0 && <Notice tone="warning" title={r.missingTitle}>{r.missingBody(unknownRoads.join(t.listSep))}</Notice>}
          {tolls.noFare.length > 0 && <Notice tone="warning" title={r.missingTitle}>{r.noFareBody(tolls.noFare.join(t.listSep), t.vehicles[vehicle.id].name)}</Notice>}
          {tolls.unknown && <Notice tone="warning" title={r.unknownTollsTitle}>{r.unknownTollsBody}</Notice>}
          {fuelStale && <Notice tone="warning" title={r.staleFuelTitle}>{r.staleFuelBody(dateLabel(t, result.fuel!.effectiveFrom))}</Notice>}
          <PassNotices passes={option.passes} month={trip.month} />
          {plan.options.length > 1 && <RoutePicker options={plan.options} pick={pick} setPick={setPick} />}
        </div>
        <div className="h-[280px] sm:h-[340px] lg:h-auto lg:min-h-[340px]">
          <RouteMap places={tripStops(trip)} routes={routeLines} pick={pick} onPick={setPick} label={route} road={roadLabel(t, option.road, option.roadName)}
            distance={t.km(result.km / legs)} time={t.duration(option.minutes)} />
        </div>
      </div>

      <div className="grid gap-6 items-start grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
        <div className="flex flex-col gap-4">
          <FamilySplit total={result.total} travellers={trip.travellers} />
          <WaysToSave plan={plan} pick={pick} setPick={setPick} trip={trip} edit={edit} />
          <div className="rounded-2xl bg-raised border border-line p-4 flex flex-col gap-3">
            <h2 className="text-lg font-semibold m-0">{r.fineTune}</h2>
            <p className="text-sm text-muted m-0">{r.fineTuneSub}</p>
            <Slider label={r.yourAverage} sub={mileageHint(t, trip)}
              value={trip.mileage} min={LIMITS.mileage.min} max={averageMax(trip)} step={LIMITS.mileage.step} format={(n) => t.kmPerL(n, unitOf(trip.fuel))}
              onChange={(n) => edit({ mileage: n }, { save: false })} onCommit={(n) => edit({ mileage: n })} />
            {/* Our own prices: a slider over the typical range. Elsewhere: the traveller's prices, never cleared here
                (an empty one would fall back to our rupee figures). */}
            {!local && <OwnPrices trip={trip} update={(p) => { if (Object.values(p).every((v) => v != null)) edit(p); }} />}
            {local && !holdsFuelPrice(trip.country, trip.fuel) && <FuelPriceField trip={trip} update={(p) => { if (p.fuelPrice != null) edit(p); }} />}
            {trip.nights > 0 && (
              <>
                {local && (
                  <Slider label={r.hotelPrice} sub={r.perRoomNight}
                    value={result.rates.roomPerNight} min={hotel.min} max={Math.max(hotel.max, result.rates.roomPerNight)} step={hotel.step}
                    format={(n) => r.aNight(t.rs(n))} onChange={(n) => edit({ roomRate: n }, { save: false })} onCommit={(n) => edit({ roomRate: n })} />
                )}
                <Stepper label={t.questions.stay.rooms} sub={result.rooms === suggested ? t.questions.stay.suggested(t.people(trip.travellers)) : t.questions.stay.wouldSuggest(suggested)}
                  value={result.rooms} min={LIMITS.rooms.min} max={trip.travellers} onChange={(n) => edit({ rooms: n === suggested ? null : n })} />
              </>
            )}
            {local && <MonthPicker trip={trip} update={(p) => edit(p)} flat />}
            <NumberField label={r.otherCosts} sub={r.otherSub} prefix={local ? r.currency : currencyOf(trip.country)} value={trip.extra || null}
              min={LIMITS.extra.min} max={LIMITS.extra.max} onCommit={(n) => edit({ extra: n ?? 0 })} />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold m-0">{r.whereMoney}</h2>
          <BreakdownBar lines={result.lines} />
          <div className="rounded-2xl bg-raised border border-line px-4">
            {lines.map((l) => (
              <CostRow key={l.category} line={l} label={costLabel(t, l, trip)} detail={costDetail(t, l, result, trip, tollNames, !tollsIncomplete(tolls))} source={costSource(t, l, result, local, !tollsIncomplete(tolls))} />
            ))}
          </div>
          <Button variant="quiet" icon={showAll ? "back" : "down"} className="self-start" onClick={() => setShowAll(!showAll)}>
            {showAll ? r.showBiggest(TOP_COSTS) : r.showAll(result.lines.length)}
          </Button>

          <h2 className="text-lg font-semibold m-0">{r.tollsCounted}</h2>
          <div className="rounded-2xl bg-raised border border-line px-4">
            {tolls.items.length === 0 && <p className="py-3 m-0 text-muted">{r.noTolls}</p>}
            {groupTolls(tolls.items).map(({ item, count, amount }, i) => (
              <div key={i} className="flex justify-between gap-3 py-3 border-b border-line last:border-0">
                <div>
                  <div className="font-semibold">{tollName(t, item)}{count > 1 && <span className="font-normal text-muted tabular"> {r.times(count)}</span>}</div>
                  <div className="text-xs text-muted">
                    {tollDetail(t, item)}
                    {item.sourceUrl && <> · <a className="-my-3.5 inline-flex min-h-11 items-center px-1.5 text-brand underline" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{r.source}</a></>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="tabular font-medium">{t.rs(amount)}</span>
                  <TrustBadge kind={item.trust} />
                </div>
              </div>
            ))}
          </div>
          {local && <p className="text-xs text-muted m-0">{r.tagNote}</p>}
        </div>
      </div>
    </div>
  );
}
