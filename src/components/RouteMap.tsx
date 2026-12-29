"use client";
// Route map. With NEXT_PUBLIC_GOOGLE_MAPS_KEY (see maps.ts) the live Google map draws every road that was priced,
// and clicking one picks it. Without it, a drawn preview of the trip, same size.
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/data.ts";
import type { LatLng } from "@/lib/tolls.ts";
import { navigateUrl } from "@/lib/trip.ts";
import { useT } from "@/i18n/I18n.tsx";
import { LiveMap } from "./LiveMap";
import { track } from "./track";
import { Icon } from "./ui";
import { MAPS_KEY, useMapsBroken } from "./maps";

type Props = { places: Place[]; routes: LatLng[][]; pick: number; onPick: (i: number) => void; label: string; road: string; distance: string; time: string };

export function RouteMap(props: Props) {
  const t = useT();
  const broken = useMapsBroken(), live = !!MAPS_KEY && !broken;
  return (
    <figure className="m-0 flex h-full w-full flex-col overflow-hidden rounded-3xl bg-raised text-ink">
      <div className="min-h-0 flex-1">{live ? <LiveMap places={props.places} routes={props.routes} pick={props.pick} onPick={props.onPick} label={props.label} /> : <PreviewMap {...props} />}</div>
      <figcaption className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:py-3">
        <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-lg font-extrabold">{props.road}</span>
        <span className="text-sm text-[#48626b] tabular">{t.map.summary(props.distance, props.time)}</span>
        {!live && <span className="text-xs text-[#48626b]">{t.map.previewNote}</span>}
        </span>
        <a href={navigateUrl(props.places)} target="_blank" rel="noopener noreferrer" onClick={() => track("Navigate")} aria-label={t.map.navigateAria(props.label)}
          className="inline-flex min-h-12 flex-none items-center justify-center gap-2 rounded-full bg-[#0c4a5b] px-5 font-bold text-white no-underline transition hover:bg-[#082f3a] active:scale-[.97]">
          <Icon name="navigate" />{t.map.navigate}
        </a>
      </figcaption>
    </figure>
  );
}


// ---- Preview (no key) ----
// Drawn at the card's real pixel size, so text stays readable on phones and the route clears the overlays.
const INSET = { top: 28, right: 40, bottom: 28, left: 40 }; // room for the pins
type XY = [number, number];

// Fit the trip's places into the free area, keeping real proportions (a degree of longitude shrinks with latitude).
function project(places: Place[], w: number, h: number): XY[] {
  const k = Math.cos((places[0].lat * Math.PI) / 180);
  const xs = places.map((p) => p.lng * k), ys = places.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [fw, fh] = [Math.max(1, w - INSET.left - INSET.right), Math.max(1, h - INSET.top - INSET.bottom)];
  const scale = Math.min(fw / (x1 - x0 || 1), fh / (y1 - y0 || 1));
  const [cx, cy] = [INSET.left + (fw - (x1 - x0) * scale) / 2, INSET.top + (fh - (y1 - y0) * scale) / 2];
  return xs.map((x, i) => [cx + (x - x0) * scale, cy + (ys[i] - y0) * scale]);
}

// Each leg bends a little, like a road rather than a ruler line.
const bend = ([ax, ay]: XY, [bx, by]: XY): XY => [(ax + bx) / 2 + (by - ay) * 0.15, (ay + by) / 2 - (bx - ax) * 0.15];
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function PreviewMap({ places, label }: Props) {
  const [ref, size] = useSize();
  return (
    <div ref={ref} className="h-full w-full bg-sunken">
      {size && <PreviewDrawing places={places} label={label} w={size.w} h={size.h} />}
    </div>
  );
}

function PreviewDrawing({ places, label, w, h }: Pick<Props, "places" | "label"> & { w: number; h: number }) {
  const t = useT();
  const pts = project(places, w, h);
  const legs = pts.slice(1).map((b, i) => ({ a: pts[i], c: bend(pts[i], b), b }));
  const d = `M${pts[0].join(",")}` + legs.map(({ c, b }) => ` Q${c.join(",")} ${b.join(",")}`).join("");
  return (
    <svg width={w} height={h} className="block" direction="ltr" role="img" aria-label={t.map.previewAria(label)}>
      {/* Scenery: hills, a river and a few side roads, stretched to the card so the preview stays calm. */}
      <svg viewBox="0 0 600 400" preserveAspectRatio="none" width={w} height={h} aria-hidden="true">
        <path d="M0 70 C120 30 220 110 330 60 S520 20 600 70 V0 H0Z" fill="var(--brand-soft)" opacity="0.7" />
        <path d="M-10 330 C110 300 170 360 300 320 S480 270 610 300" fill="none" stroke="var(--info-soft)" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <g stroke="var(--line)" strokeWidth="3" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
          <path d="M60 0 L140 400" /><path d="M0 230 L600 170" /><path d="M470 0 L540 400" /><path d="M250 400 L330 0" />
        </g>
      </svg>
      <path d={d} fill="none" stroke="var(--surface-raised)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} pathLength={1} className="draw" fill="none" stroke="var(--brand)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map(([x, y], i) => {
        const last = i === pts.length - 1, end = i === 0 || last;
        const right = x < w - 140; // keep labels inside the card
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle r={end ? 10 : 7} fill={last ? "var(--cat-stay)" : end ? "var(--brand)" : "var(--surface-raised)"} stroke={end ? "var(--surface-raised)" : "var(--brand)"} strokeWidth="3" />
            <text x={right ? 16 : -16} y="5" textAnchor={right ? "start" : "end"} fontSize="15" fontWeight="600" fill="var(--ink)" stroke="var(--surface-raised)" strokeWidth="4" paintOrder="stroke">
              {places[i].name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
