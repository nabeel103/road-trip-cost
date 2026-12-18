"use client";
// First screen. One question, one button, the road behind it (TripApp draws the road) (Hooked: trigger, then the easiest action).
// The destination in the headline changes every few seconds (variable reward); a returning visitor sees
// their last trip first (investment: what they already worked out brings them back).
import { useEffect, useState } from "react";
import { INTRO_DESTINATIONS } from "@/lib/data.ts";
import { useT } from "@/i18n/I18n.tsx";
import { Button } from "./ui";
import { cityPlace, shortName, tForQuery } from "./format";
import { useRecentTrips } from "./recent";

const ROTATE_MS = 2600;

export function Intro({ begin }: { begin: (destinationId: string) => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [last] = useRecentTrips();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % INTRO_DESTINATIONS.length), ROTATE_MS);
    return () => clearInterval(id);
  }, []);

  const destId = INTRO_DESTINATIONS[i];
  const [before, after] = t.intro.headline;
  return (
    <div className="enter flex flex-col gap-6">
        <h1 className="m-0 max-w-[13ch] font-display text-[44px] font-bold leading-[46px] tracking-tight sm:text-[68px] sm:leading-[70px]">
          <span className="sr-only">{t.intro.srTitle}</span>
          <span aria-hidden="true">{before}<span key={destId} className="intro-word inline-block">{shortName(cityPlace(t, destId)?.name ?? destId)}</span>{after}</span>
        </h1>
        <p className="m-0 max-w-[40ch] text-[18px] text-muted">{t.intro.sub}</p>

        <div className="flex flex-col items-start gap-3">
          <Button size="lg" onClick={() => begin(destId)}>{t.intro.cta}</Button>
          <span className="text-sm font-medium text-ink">{t.intro.free}</span>
        </div>

        {last && (
          <a href={`?${last.q}`} className="self-start rounded-2xl border border-line bg-raised/95 px-4 py-3 no-underline text-ink shadow-card hover:border-brand">
            <span className="block text-sm text-muted">{t.intro.lastTrip}</span>
            <span className="block font-semibold">{last.label}, {t.each(tForQuery(t, last.q).rs(last.perPerson))}</span>
          </a>
        )}
    </div>
  );
}
