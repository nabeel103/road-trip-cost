"use client";
// Route map. With NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY (a browser key restricted to this site's domain and to the
// Maps Embed API only) it shows the live Google map. Without it, a drawn preview of the same trip, same size,
// so the result layout can be designed before the key exists.
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/data.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY;

const ll = (p: Place) => `${p.lat},${p.lng}`;

type Props = { places: Place[]; label: string; road: string; distance: string; time: string; tolls: number };

export function RouteMap(props: Props) {
  const t = useT();
  return (
    <figure className="relative m-0 h-full w-full overflow-hidden rounded-3xl border border-line bg-raised">
      {KEY ? <GoogleMap {...props} /> : <PreviewMap {...props} />}
      <figcaption className="absolute start-3 top-3 flex flex-col gap-0.5 rounded-2xl bg-raised/95 px-4 py-2.5 shadow-[var(--shadow-card)]">
        <span className="font-semibold">{props.road}</span>
        <span className="text-sm text-muted tabular">{t.map.summary(props.distance, props.time)}</span>
      </figcaption>
    </figure>
  );
}

function GoogleMap({ places, label }: Props) {
  const t = useT(), language = useLocale();
  const q = new URLSearchParams({ key: KEY!, origin: ll(places[0]), destination: ll(places.at(-1)!), mode: "driving", language });
  if (places.length > 2) q.set("waypoints", places.slice(1, -1).map(ll).join("|"));
  return <iframe title={t.map.aria(label)} src={`https://www.google.com/maps/embed/v1/directions?${q}`} className="h-full w-full border-0" loading="lazy" allowFullScreen />;
}

// ---- Preview (no key) ----
// Drawn at the card's real pixel size, so text stays readable on phones and the route clears the overlays.
const INSET = { top: 96, right: 40, bottom: 48, left: 40 }; // room for the route box (top) and preview note (bottom)
const MAX_MARKS = 6;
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
const onCurve = (a: XY, c: XY, b: XY, t: number): XY =>
  [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * (1 - t) * t * c[i] + t ** 2 * b[i]) as XY;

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

function PreviewMap({ places, label, tolls }: Props) {
  const t = useT();
  const [ref, size] = useSize();
  return (
    <div ref={ref} className="h-full w-full bg-sunken">
      {size && <PreviewDrawing places={places} label={label} tolls={tolls} w={size.w} h={size.h} />}
      <p className="absolute bottom-3 end-3 m-0 rounded-full bg-raised/95 px-3 py-1 text-xs text-muted shadow-[var(--shadow-card)]">{t.map.previewNote}</p>
    </div>
  );
}

function PreviewDrawing({ places, label, tolls, w, h }: Pick<Props, "places" | "label" | "tolls"> & { w: number; h: number }) {
  const t = useT();
  const pts = project(places, w, h);
  const legs = pts.slice(1).map((b, i) => ({ a: pts[i], c: bend(pts[i], b), b }));
  const d = `M${pts[0].join(",")}` + legs.map(({ c, b }) => ` Q${c.join(",")} ${b.join(",")}`).join("");
  // ponytail: preview toll markers are evenly spaced, not real plaza positions (the Google embed shows none).
  // Send plaza coordinates with the plan and switch to the Maps JavaScript API if real markers are wanted.
  const n = Math.min(tolls, MAX_MARKS);
  const marks = Array.from({ length: n }, (_, k) => {
    const t = ((k + 1) / (n + 1)) * legs.length, i = Math.min(Math.floor(t), legs.length - 1);
    return onCurve(legs[i].a, legs[i].c, legs[i].b, t - i);
  });
  return (
    <svg width={w} height={h} className="block" role="img" aria-label={t.map.previewAria(label)}>
      {/* Scenery: hills, a river and a few side roads, stretched to the card so the preview stays calm. */}
      <svg viewBox="0 0 600 400" preserveAspectRatio="none" width={w} height={h} aria-hidden="true">
        <path d="M0 70 C120 30 220 110 330 60 S520 20 600 70 V0 H0Z" fill="var(--brand-soft)" opacity="0.7" />
        <path d="M-10 330 C110 300 170 360 300 320 S480 270 610 300" fill="none" stroke="var(--info-soft)" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <g stroke="var(--line)" strokeWidth="3" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
          <path d="M60 0 L140 400" /><path d="M0 230 L600 170" /><path d="M470 0 L540 400" /><path d="M250 400 L330 0" />
        </g>
      </svg>
      <path d={d} fill="none" stroke="var(--surface-raised)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="var(--brand)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {marks.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <rect x="-13" y="-9" width="26" height="18" rx="9" fill="var(--cat-toll)" stroke="var(--surface-raised)" strokeWidth="2" />
          <text y="4" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">{t.map.toll}</text>
        </g>
      ))}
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
