"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { VEHICLES, LIMITS, HILL_FUEL_FACTOR, unitOf, FUEL_STALE_DAYS, SEASONAL_PASSES, currencyOf, daysSince, hasLocalData, suggestedRooms } from "@/lib/data.ts";
import { closedPasses, tripStops } from "@/lib/trip.ts";
import { groupTolls, tollsIncomplete } from "@/lib/tolls.ts";
import { waysToSave, type Saving } from "@/lib/savings.ts";
import type { TripInput } from "@/lib/input.ts";
import type { RouteOption, TripPlan } from "@/lib/trip.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { BreakdownBar, Button, CostRow, FuelCredit, FuelPump, Icon, Notice, NumberField, Slider, Stepper, Odometer, TotalCard, TrustBadge, radioKeys } from "./ui";
import { RouteMap } from "./RouteMap";
import { TripSkyline } from "./TripSkyline";
import { landOf } from "./useRouteShape";
import { AdSlot } from "./AdSlot";
import { FoodPriceField, FuelPriceField, averageMax, MonthPicker, OwnPrices, RentField } from "./Questions";
import { track } from "./track";
import { costDetail, costLabel, costSource, dateLabel, mileageHint, roadLabel, routeLabel, savingText, stayLabel, tollDetail, tollName, vehicleLabel, fuelMix, fuelName } from "./format";

type Edit = (p: Partial<TripInput>, o?: { save?: boolean }) => void;

// The line that opens a folded card.
const Fold = ({ title, detail }: { title: string; detail: string }) => (
  <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
    <h2 className="font-display m-0 flex-1 text-xl font-extrabold tracking-tight">{title}</h2>
    <span className="font-bold tabular">{detail}</span>
    <span className="transition group-open:rotate-180"><Icon name="down" /></span>
  </summary>
);

function RoutePicker({ options, pick, setPick, legs }: { legs: number; options: RouteOption[]; pick: number; setPick: (i: number) => void }) {
  const t = useT(), r = t.result;
  // A total with tolls missing isn't comparable, so it can't be called cheapest.
  const complete = options.filter((o) => !tollsIncomplete(o.tolls));
  const cheapestTotal = Math.min(...complete.map((o) => o.result.total));
  const fastestMinutes = Math.min(...options.map((o) => o.minutes));
  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-display text-2xl font-extrabold tracking-tight m-0">{r.chooseRoad}</h2>
      <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]" role="radiogroup" aria-label={r.route} onKeyDown={radioKeys}>
        {options.map((o, i) => {
          const incomplete = tollsIncomplete(o.tolls);
          const tags = [o.minutes === fastestMinutes && r.fastest, complete.length > 1 && !incomplete && o.result.total === cheapestTotal && r.cheapest].filter(Boolean);
          return (
            <button key={`${o.road}-${i}`} role="radio" aria-checked={i === pick} tabIndex={i === pick ? 0 : -1} onClick={() => setPick(i)}
              className="choice text-start rounded-2xl border-[1.5px] border-line-strong bg-raised p-4 flex flex-col gap-1 hover:border-brand">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-lg font-extrabold"><span>{roadLabel(t, o.road, o.roadName, o.by)}</span><span className="tabular">{t.rs(o.result.total)}</span></span>
              <span className="text-sm text-muted tabular">{[legs === 2 ? r.eachWay(t.duration(o.minutes)) : t.duration(o.minutes), t.km(o.result.km / legs), ...tags].join(t.listSep)}</span>
              {incomplete && <span className="self-start rounded-full bg-saffron-soft px-2.5 py-0.5 text-xs font-semibold text-saffron-ink">{r.incomplete}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function useShare(title: string, text: string) {
  const [copied, setCopied] = useState<{ what: "link" | "text"; ok: boolean } | null>(null);
  const copy = async (what: "link" | "text", value: string) => {
    let ok = true;
    try { await navigator.clipboard.writeText(value); track(`Copy ${what}`); }
    catch { ok = false; } // no permission, or an in-app browser without a clipboard
    setCopied({ what, ok });
    setTimeout(() => setCopied(null), 3000);
  };
  return {
    copied,
    share: async () => {
      track("Share");
      const url = location.href;
      if (navigator.share) {
        try { await navigator.share({ title, text, url }); return; }
        catch (e) { if ((e as Error).name === "AbortError") return; } // closed by the visitor; anything else: WhatsApp
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    },
    copy,
  };
}

// The browser's own print window saves the PDF (PrintSheet is what it prints). The page's title names the file.
function savePdf(name: string) {
  track("Download PDF");
  const title = document.title;
  document.title = name;
  window.addEventListener("afterprint", () => { document.title = title; }, { once: true });
  window.print();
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
    <section className="rounded-3xl bg-raised p-5 sm:p-6 shadow-card flex flex-col gap-3">
      <h2 className="font-display text-2xl font-extrabold tracking-tight m-0">{t.result.waysToSave}</h2>
      <div role="status">
        {holds && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-soft ps-4 pe-1">
            <span className="text-sm font-medium">{t.result.applied(applied.title)}</span>
            <Button variant="quiet" onClick={undo}>{t.result.undo}</Button>
          </div>
        )}
      </div>
      {tips.map((s) => {
        const { title, detail } = savingText(t, s, s.kind === "route" ? plan.options[s.pick].result.km / (plan.input.trip === "return" ? 2 : 1) : null);
        return (
          <button key={s.kind} onClick={() => apply(s, title)}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-surface px-4 py-3.5 text-start transition hover:bg-brand-soft active:scale-[.985]">
            {/* Wraps under the title on phones instead of squeezing it to a word a line. */}
            <span className="font-semibold">{title}</span>
            <span className="rounded-full bg-go px-3 py-1 text-sm font-bold text-ink tabular">{detail}</span>
          </button>
        );
      })}
      {tips.length > 0 && <span className="text-xs text-muted">{t.result.applyHint}</span>}
    </section>
  );
}

type Warning = { tone: "warning" | "danger" | "info"; title: string; body: string };

// Winter-closed passes on this road: a warning for the month chosen, or their usual months when none is chosen.
function passWarning(t: ReturnType<typeof useT>, passes: string[], month: number | null): Warning | null {
  const r = t.result;
  if (!passes.length) return null;
  const monthName = (m: number) => new Date(2026, m - 1, 1).toLocaleDateString(t.dateLocale, { month: "long" });
  const names = (ids: string[]) => ids.map((id) => t.passes[id as keyof typeof t.passes] ?? id).join(t.listSep);
  const closed = closedPasses(passes, month);
  if (month != null) return closed.length ? { tone: "danger", title: r.closedTitle, body: r.closedBody(names(closed), monthName(month)) } : null;
  return {
    tone: "info", title: r.seasonalTitle,
    body: passes.map((id) => {
      const open = SEASONAL_PASSES.find((p) => p.id === id)!.openMonths;
      return r.seasonalBody(names([id]), monthName(open[0]), monthName(open[open.length - 1]));
    }).join(" "),
  };
}

// The trip on paper: hidden on screen, and the only thing printed (globals.css hides the rest of the page).
function PrintSheet({ title, drive, answers, warnings, rows, option, travellers, credit }: {
  title: string; drive: string; answers: [string, string, () => void][]; warnings: Warning[]; rows: ReactNode; option: RouteOption; travellers: number; credit: ReactNode;
}) {
  const t = useT(), { result, tolls } = option;
  return (
    <div className="print-sheet hidden flex-col gap-5 print:flex">
      <div>
        <div className="text-sm text-muted">{t.appName}</div>
        <h2 className="m-0 text-3xl font-extrabold">{title}</h2>
        <div className="text-muted">{drive}</div>
      </div>
      <div className="flex flex-wrap gap-x-12 gap-y-2">
        <div><div className="text-sm text-muted">{t.total.estimated}</div><div className="text-3xl font-extrabold">{t.rs(result.total)}</div><div className="text-sm text-muted">{t.total.likely(t.rs(result.range[0]), t.rs(result.range[1]))}</div></div>
        <div><div className="text-sm text-muted">{t.total.perPerson(travellers)}</div><div className="text-3xl font-extrabold">{t.rs(result.perPerson)}</div></div>
      </div>
      {warnings.map((w, i) => <Notice key={i} tone={w.tone} title={w.title}>{w.body}</Notice>)}
      <div>
        <h2 className="m-0 text-xl font-extrabold">{t.result.whereMoney}</h2>
        {rows}
        {credit}
      </div>
      {tolls.items.length > 0 && (
        <div>
          <h2 className="m-0 text-xl font-extrabold">{t.result.tollsCounted}</h2>
          {groupTolls(tolls.items).map(({ item, count, amount }, i) => (
            <div key={i} className="flex justify-between gap-3 border-b border-line py-1.5">
              <span>{tollName(t, item)}{count > 1 && ` ${t.result.times(count)}`} <span className="text-xs text-muted">{tollDetail(t, item)}</span></span>
              <span className="tabular font-bold whitespace-nowrap">{t.rs(amount)}</span>
            </div>
          ))}
        </div>
      )}
      <div>
        <h2 className="m-0 text-xl font-extrabold">{t.result.changeAnswers}</h2>
        {answers.map(([what, text]) => <div key={what} className="flex justify-between gap-3 border-b border-line py-1.5"><span className="text-muted">{what}</span><span className="font-semibold">{text}</span></div>)}
      </div>
    </div>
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
    <div className="rounded-3xl bg-raised p-5 sm:p-6 shadow-card flex flex-col gap-3">
      <h2 className="font-display text-2xl font-extrabold tracking-tight m-0">{r.splitTitle}</h2>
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

// The total stays in sight while the page is scrolled: a change to a slider or a saving shows at once.
// hidden: out of sight but still there, so the space the footer keeps for it does not jump.
function StickyTotal({ total, perPerson, share, hidden }: { total: number; perPerson: number; share: () => void; hidden: boolean }) {
  const t = useT();
  return (
    <div data-sticky-total className={`${hidden ? "invisible " : ""}on-petrol fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-[640px] items-center justify-between gap-3 rounded-full bg-brand py-2 ps-6 pe-2 shadow-[0_12px_40px_rgb(6_43_54/0.45)] panel-pop`}>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <span className="text-xl font-extrabold text-go sm:text-2xl"><Odometer text={t.rs(total)} /></span>
        <span className="text-sm text-muted tabular">{t.each(t.rs(perPerson))}</span>
      </span>
      <Button icon="share" onClick={share} aria-label={t.result.share}><span className="hidden sm:inline">{t.result.share}</span></Button>
    </div>
  );
}

export function Result({ plan, option, pick, setPick, trip, edit, editRoute, editAnswer }: {
  plan: TripPlan; option: RouteOption; pick: number; setPick: (i: number) => void; trip: TripInput;
  edit: Edit; editRoute: () => void; editAnswer: (step: number) => void;
}) {
  const t = useT(), r = t.result, locale = useLocale();
  const answer = useRef<HTMLDivElement>(null);
  const [passed, setPassed] = useState(false); // the total has scrolled off the top
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setPassed(!e.isIntersecting && e.boundingClientRect.top < 0));
    seen.observe(answer.current!);
    return () => seen.disconnect();
  }, []);
  const ad = useRef<HTMLDivElement>(null);
  const [adSeen, setAdSeen] = useState(false); // AdSense allows nothing over an ad: the total steps aside for it
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setAdSeen(e.isIntersecting));
    seen.observe(ad.current!);
    return () => seen.disconnect();
  }, []);
  const { result, tolls } = option;
  const vehicle = VEHICLES.find((v) => v.id === trip.vehicle)!;
  const suggested = suggestedRooms(trip.travellers);
  const route = routeLabel(t, trip);
  const routeLines = useMemo(() => plan.options.map((o) => o.line), [plan.options]);
  const local = hasLocalData(trip.country);
  const legs = trip.trip === "return" ? 2 : 1;
  // Each answer and the question it belongs to.
  const answers: [string, string, () => void][] = [
    [r.route, [route, legs === 2 ? t.questions.drive.return : t.questions.drive.oneway].join(t.listSep), editRoute],
    [t.questions.who.travellers, t.people(trip.travellers), () => editAnswer(0)], [t.questions.drive.vehicle, [vehicleLabel(t, trip), trip.rental && t.questions.drive.rental].filter(Boolean).join(t.listSep), () => editAnswer(1)],
    [t.categories.fuel, result.octane ? t.questions.fill.mix : t.fuels[trip.fuel], () => editAnswer(2)],
    [t.questions.stay.where, stayLabel(t, trip), () => editAnswer(3)],
    [t.categories.food, trip.food != null ? t.questions.eat.own : t.questions.eat.ways[trip.meals ?? trip.style].name, () => editAnswer(4)],
  ];
  // The land behind the estimate. Opened by a link, only how hilly the road is is known, and that both ends are towns.
  const land = useMemo(() => landOf(trip, pick) ?? { rise: [Math.min(1, (option.result.fuelFactor - 1) / (HILL_FUEL_FACTOR - 1))], town: [0.9, 0.5, 0, 0, 0, 0, 0, 0.4, 0.8], fast: [0] }, [trip, pick, option.result.fuelFactor]);
  const fuelLine = result.lines.find((l) => l.category === "fuel")!, unit = unitOf(trip.fuel);
  const { share, copy, copied } = useShare(r.shareTitle, r.shareText(route, t.rs(fuelLine.amount), t.rs(result.total), t.rs(result.perPerson), trip.travellers));
  // Costs of nothing are left out, but never a toll: "none" and "not known" are both worth saying.
  const lines = result.lines.filter((l) => l.amount > 0 || (l.category === "toll" && !tollsIncomplete(tolls)));
  const tollNames = tolls.items.map((x) => tollName(t, x));
  const hotel = LIMITS.roomRateSlider;
  const unknownRoads = tolls.missing.filter((road) => !tolls.noFare.includes(road));
  const ourFuel = result.fuel?.price;
  const fuelStale = result.fuel != null && !result.fuel.average && trip.fuelPrice == null && daysSince(result.fuel.effectiveFrom) > FUEL_STALE_DAYS;
  const drive = (legs === 2 ? t.map.summary : t.landing.roadLine)(t.km(result.km / legs), t.duration(option.minutes));
  // What the total leaves out or may have wrong: on the page, in the PDF and in the copied text.
  const warn = (title: string, body: string): Warning => ({ tone: "warning", title, body });
  const warnings = [
    ...(plan.towns ?? []).map((names, i) => names && warn(r.townTitle(plan.places[i]), r.townBody(names[locale]))),
    tolls.noRoadNames && warn(r.noNamesTitle, r.noNamesBody),
    unknownRoads.length > 0 && warn(r.missingTitle, r.missingBody(unknownRoads.join(t.listSep))),
    tolls.noFare.length > 0 && warn(r.missingTitle, r.noFareBody(tolls.noFare.join(t.listSep), t.vehicles[vehicle.id].name)),
    tolls.unknown && warn(r.unknownTollsTitle, r.unknownTollsBody),
    fuelStale && warn(r.staleFuelTitle, r.staleFuelBody(dateLabel(t, result.fuel!.effectiveFrom))),
    passWarning(t, option.passes, trip.month),
  ].filter((w): w is Warning => !!w);
  const costRows = lines.map((l) => (
    <CostRow key={l.category} line={l} label={costLabel(t, l, trip, result)} detail={costDetail(t, l, result, trip, tollNames, !tollsIncomplete(tolls))} source={costSource(t, l, result, local, !tollsIncomplete(tolls))} />
  ));
  const asText = () => [
    r.shareTitle, ...answers.map(([what, text]) => `${what}: ${text}`), drive, "",
    ...lines.map((l) => `${costLabel(t, l, trip, result)}: ${t.rs(l.amount)}`), "",
    `${t.total.estimated}: ${t.rs(result.total)}`, `${t.total.perPerson(trip.travellers)}: ${t.rs(result.perPerson)}`, "",
    ...warnings.map((w) => `${w.title}. ${w.body}`), location.href,
  ].join("\n");

  return (
    <>
      <PrintSheet title={route} drive={drive} answers={answers} warnings={warnings} rows={costRows} option={option} travellers={trip.travellers}
        credit={fuelLine.trust !== "yours" && <FuelCredit fuel={result.fuel} />} />
      {/* The answer first, with the road it is for. */}
      <div className="on-petrol relative isolate bg-brand">
        <TripSkyline land={land} vehicle={trip.vehicle} />
        <div className="mx-auto grid w-full max-w-[1280px] grid-cols-1 gap-8 px-5 pt-24 pb-32 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:gap-12 lg:pt-28 lg:pb-36">
          <div className="flex min-w-0 flex-col gap-7">
            <div className="flex flex-col gap-4">
              <h1 className="font-display text-4xl leading-[1.05] font-extrabold tracking-tight text-balance m-0 sm:text-5xl">{route}</h1>
            </div>
            <div ref={answer} className="flex flex-col gap-6">
              <FuelPump label={t.questions.drive.pump(fuelName(t, trip, result.octane))} amount={t.rs(fuelLine.amount)}
                rows={[[t.km(result.km), legs === 2 ? t.questions.drive.return : t.questions.drive.oneway], [t.litres(Math.round(result.litres), unit), t.kmPerL(trip.mileage, unit)], result.octane ? [t.rs(Math.round(fuelLine.amount / result.litres)), t.questions.fill.average] : [t.rs(result.fuelPrice), t.questions.drive.per(unit)]]}>
                {[result.octane > 0 && fuelMix(t, result.litres, result.octane, trip.octanePrice!, result.fuelPrice), costSource(t, fuelLine, result, local, true), result.fuelFactor >= 1.005 && r.hillsAdd(Math.round((result.fuelFactor - 1) * 100))].filter(Boolean).map((s) => s + t.stop).join(" ") || t.trust[fuelLine.trust]}
                {fuelLine.trust !== "yours" && <FuelCredit fuel={result.fuel} />}
              </FuelPump>
              <TotalCard total={result.total} range={result.range} perPerson={result.perPerson} travellers={trip.travellers} />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="lg" icon="share" onClick={share}>{r.share}</Button>
                <Button size="lg" variant="ghost" icon="download" onClick={() => savePdf(`${r.shareTitle} - ${route}`)}>{r.pdf}</Button>
                <Button size="lg" variant="ghost" icon="copy" onClick={() => copy("text", asText())}><span aria-live="polite">{copied?.what !== "text" ? r.copyText : copied.ok ? r.textCopied : r.textFailed}</span></Button>
                <Button size="lg" variant="ghost" icon="link" onClick={() => copy("link", location.href)}><span aria-live="polite">{copied?.what !== "link" ? r.copy : copied.ok ? r.copied : r.copyFailed}</span></Button>
                <span className="basis-full text-sm text-muted">{r.saved}</span>
              </div>
            </div>
          </div>
          <div className="h-[420px] lg:h-auto lg:min-h-[480px]">
            <RouteMap places={tripStops(trip)} routes={routeLines} pick={pick} onPick={setPick} label={route} road={roadLabel(t, option.road, option.roadName, option.by)}
              summary={drive} />
          </div>
        </div>
      </div>

      <div className={`mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-5 pt-8 pb-12 sm:px-8 lg:pt-12`}>
      <div className="flex flex-col gap-3 empty:hidden">
        {warnings.map((w) => <Notice key={w.title + w.body} tone={w.tone} title={w.title}>{w.body}</Notice>)}
      </div>
      {plan.options.length > 1 && <RoutePicker legs={legs} options={plan.options} pick={pick} setPick={setPick} />}

      <div className="grid grid-cols-1 gap-10 items-start lg:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-extrabold tracking-tight m-0">{r.whereMoney}</h2>
          <BreakdownBar lines={result.lines} />
          <div className="rounded-3xl bg-raised px-5 shadow-card">
            {costRows}
          </div>
          <details className="group rounded-3xl bg-raised px-5 shadow-card">
            <Fold title={r.tollsCounted} detail={tolls.items.length ? t.rs(tolls.total) : ""} />
            {tolls.items.length === 0 && <p className="py-3 m-0 text-muted">{r.noTolls}</p>}
            {groupTolls(tolls.items).map(({ item, count, amount }, i) => (
              <div key={i} className="flex justify-between gap-3 py-3 border-b border-line last:border-0">
                <div>
                  <div className="font-semibold">{tollName(t, item)}{count > 1 && <span className="font-normal text-muted tabular"> {r.times(count)}</span>}</div>
                  <div className="text-xs text-muted">
                    {tollDetail(t, item)}
                    {item.sourceUrl && <>{" "}<a className="-my-3.5 inline-flex min-h-11 items-center px-1.5 text-brand underline" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{r.source}</a></>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="tabular font-bold whitespace-nowrap">{t.rs(amount)}</span>
                  <TrustBadge kind={item.trust} />
                </div>
              </div>
            ))}
            {local && <p className="text-xs text-muted">{r.tagNote}</p>}
          </details>
          {/* After the whole answer, clear of anything to tap. */}
          <div ref={ad} className="pt-4 empty:hidden has-[ins[data-ad-status=unfilled]]:hidden"><AdSlot at="result" /></div>
        </div>

        <div className="flex flex-col gap-4">
          <section className="rounded-3xl bg-raised px-5 py-2 shadow-card" aria-label={r.changeAnswers}>
            {answers.map(([what, text, change]) => (
              <button key={what} onClick={change} aria-label={r.changeAnswer(`${what}, ${text}`)} className="flex min-h-13 w-full items-center justify-between gap-3 border-b border-line py-2 text-start font-semibold transition last:border-0 hover:text-brand">
                <span className="flex flex-col"><span className="text-xs font-normal text-muted">{what}</span>{text}</span><Icon name="edit" size={16} />
              </button>
            ))}
          </section>
          <WaysToSave plan={plan} pick={pick} setPick={setPick} trip={trip} edit={edit} />
          <FamilySplit total={result.total} travellers={trip.travellers} />
          <details className="group rounded-3xl bg-raised px-5 shadow-card">
            <Fold title={r.fineTune} detail="" />
            <div className="flex flex-col gap-4 pb-5">
            <p className="text-sm text-muted m-0">{r.fineTuneSub}</p>
            <Slider label={r.yourAverage} sub={mileageHint(t, trip)}
              value={trip.mileage} min={LIMITS.mileage.min} max={averageMax(trip)} step={LIMITS.mileage.step} format={(n) => t.kmPerL(n, unitOf(trip.fuel))}
              onChange={(n) => edit({ mileage: n }, { save: false })} onCommit={(n) => edit({ mileage: n })} />
            {/* Our own prices: a slider over the typical range. Elsewhere: the traveller's prices, never cleared here
                (an empty one would fall back to our rupee figures), but for fuel where we have the country's average. */}
            {!local && <OwnPrices trip={trip} ourFuel={ourFuel} update={(p) => { if (Object.entries(p).every(([k, v]) => v != null || (k === "fuelPrice" && ourFuel != null))) edit(p); }} />}
            {/* Cleared, it goes back to our price; where we hold none the traveller's stays. */}
            {local && <FuelPriceField trip={trip} ours={ourFuel} update={(p) => { if (p.fuelPrice != null || ourFuel != null) edit(p); }} />}
            {/* Required: an emptied box keeps the last rent. */}
            {trip.rental && <RentField trip={trip} update={(p) => { if (p.rent != null) edit(p); }} />}
            {trip.nights > 0 && trip.stay === "hotel" && (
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
            {local && <FoodPriceField trip={trip} update={edit} />}
            {local && <MonthPicker trip={trip} update={(p) => edit(p)} flat />}
            <NumberField label={r.otherCosts} sub={r.otherSub} prefix={local ? r.currency : currencyOf(trip.country)} value={trip.extra || null}
              min={LIMITS.extra.min} max={LIMITS.extra.max} onCommit={(n) => edit({ extra: n ?? 0 })} />
            </div>
          </details>
        </div>
      </div>
      </div>
      {passed && <StickyTotal total={result.total} perPerson={result.perPerson} share={share} hidden={adSeen} />}
    </>
  );
}
