"use client";
// The real Google map (Maps JavaScript API): every road option drawn, the picked one on top, a pin per place.
// Clicking a grey road picks it. Editable (the planner): clicking the map adds a stop, dragging a pin moves that
// place; Google names the spot (src/lib/places.ts placeAt). Used only when MAPS_KEY is set and Google hasn't
// failed (useMapsBroken): any failure here marks the map broken, and the page shows its drawn picture instead.
import { useEffect, useRef, useState } from "react";
import { LIMITS, type Place } from "@/lib/data.ts";
import type { LatLng } from "@/lib/tolls.ts";
import type { ErrorKey } from "@/lib/input.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { MAP_ID, loadMaps, markMapsBroken, placeAtPoint } from "./maps";

const DRAW_MS = 1500;
const SHARP_MS = 4000; // on a slow line the map is shown after this, sharp or not

export type MapEdit = { add: (p: Place) => void; move: (i: number, p: Place) => void; canAdd: boolean };
// busy: the roads are still being looked up; only the pins stand then.
type Props = { busy?: boolean; places: Place[]; routes: LatLng[][]; pick: number; onPick?: (i: number) => void; edit?: MapEdit; label: string };

// Colours as the page's (the map can't read CSS variables).
const PICKED = "#0c4a5b", OTHER = "#7d949c", START = "#0c4a5b", END = "#e4573d", STOP = "#ffc22e";

export function LiveMap({ places, routes, pick, onPick, edit, label, busy }: Props) {
  const t = useT(), locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [sharp, setSharp] = useState(false); // its first picture is complete: shown, and the road drawn, only then
  const [note, setNote] = useState<string | null>(null);
  // The latest callbacks, so the map's listeners (set up once) never call stale ones.
  const live = useRef({ onPick, edit, t, locale });
  useEffect(() => { live.current = { onPick, edit, t, locale }; });

  // Name a point picked on the map, then hand it on; say so while waiting, and if it fails.
  const named = useRef(async (lat: number, lng: number, apply: (p: Place) => void) => {
    const { t, locale } = live.current;
    setNote(t.map.finding);
    try { apply(await placeAtPoint(lat, lng, locale)); setNote(null); }
    catch (e) { setNote(t.errors[(e as Error).message as ErrorKey] ?? t.errors.unknown); }
  });

  useEffect(() => {
    let gone = false, timer: ReturnType<typeof setTimeout> | undefined;
    loadMaps(locale).then(() => {
      if (gone || !box.current || !google.maps.marker) return;
      // No centre or zoom: the fit below sets the first view. Opened anywhere else, the map would stretch that
      // view's picture over the trip, a blur, until the trip's own had loaded.
      const m = new google.maps.Map(box.current, {
        mapId: MAP_ID, clickableIcons: false,
        gestureHandling: "cooperative", streetViewControl: false, mapTypeControl: false,
      });
      m.addListener("click", (e: google.maps.MapMouseEvent) => {
        const { edit, t } = live.current;
        if (!edit || !e.latLng) return;
        if (!edit.canAdd) { setNote(t.map.full(LIMITS.stops.max)); return; }
        named.current(e.latLng.lat(), e.latLng.lng(), (p) => live.current.edit?.add(p));
      });
      google.maps.event.addListenerOnce(m, "tilesloaded", () => setSharp(true));
      timer = setTimeout(() => setSharp(true), SHARP_MS);
      setMap(m);
    }).catch(markMapsBroken);
    return () => { gone = true; clearTimeout(timer); };
    // The map is made once; its language is the page's when it first loads (see maps.ts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fit the map to the trip when the places or roads change (not when another road is picked).
  const fitKey = JSON.stringify([places.map((p) => [p.lat, p.lng]), routes.map((r) => r.length)]);
  useEffect(() => {
    if (!map || !places.length) return;
    try {
      const b = new google.maps.LatLngBounds();
      for (const p of places) b.extend({ lat: p.lat, lng: p.lng });
      for (const r of routes) for (const [lat, lng] of r) b.extend({ lat, lng });
      // On the planner the site's name, the hint and the panel cover the edges.
      map.fitBounds(b, live.current.edit ? { top: 96, right: 48, bottom: 104, left: 48 } : 48);
    } catch { markMapsBroken(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);

  // Roads and pins, redrawn whenever anything shown changes. A road seen for the first time is drawn from A to B.
  const roadKey = routes.map((r) => [r.length, r[0], r.at(-1)].join()).join(";"), drawn = useRef("");
  const editable = !!edit;
  useEffect(() => {
    if (!map || !sharp) return;
    const lines: google.maps.Polyline[] = [], pins: google.maps.marker.AdvancedMarkerElement[] = [];
    let raf = 0;
    // A map Google refused can throw even while it is being taken away, which would take the page down with it.
    const clear = () => {
      cancelAnimationFrame(raf);
      try { for (const l of lines) l.setMap(null); for (const m of pins) m.map = null; } catch { markMapsBroken(); }
    };
    try { draw(); } catch { clear(); markMapsBroken(); }
    return clear;

    function draw() {
      routes.forEach((r, i) => {
        const picked = i === pick;
        const line = new google.maps.Polyline({
          map, path: r.map(([lat, lng]) => ({ lat, lng })), clickable: !picked && routes.length > 1,
          strokeColor: picked ? PICKED : OTHER, strokeOpacity: picked ? 0.95 : 0.7, strokeWeight: picked ? 6 : 5, zIndex: picked ? 2 : 1,
        });
        line.addListener("click", () => live.current.onPick?.(i));
        lines.push(line);
      });
      if (routes.length && drawn.current !== roadKey) {
        const path = routes[pick] ?? routes[0], line = lines[pick] ?? lines[0], rest = lines.filter((l) => l !== line);
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, tip = { icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: STOP, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 }, offset: "100%" };
        const from = performance.now();
        const step = (now: number) => {
          const k = Math.min(1, Math.max(0, now - from) / DRAW_MS), eased = 1 - (1 - k) ** 3;
          try {
            line.setPath(path.slice(0, Math.max(2, Math.ceil(path.length * eased))).map(([lat, lng]) => ({ lat, lng })));
            line.set("icons", k < 1 ? [tip] : []);
          } catch { markMapsBroken(); return; }
          if (k < 1) { raf = requestAnimationFrame(step); return; }
          drawn.current = roadKey;
          for (const l of rest) l.setVisible(true); // the other roads once the main one is there
        };
        if (still) drawn.current = roadKey;
        else { for (const l of rest) l.setVisible(false); line.setPath([]); raf = requestAnimationFrame(step); }
      }
      const last = places.length - 1;
      places.forEach((p, i) => {
        const end = i === 0 || i === last;
        const pin = new google.maps.marker.PinElement({
          glyphText: i === 0 ? "A" : i === last ? "B" : String(i), glyphColor: end ? "#fff" : PICKED,
          background: i === 0 ? START : i === last ? END : STOP, borderColor: end ? "#fff" : PICKED,
        });
        const marker = new google.maps.marker.AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, title: p.name, content: pin, gmpDraggable: editable, zIndex: 3 });
        if (editable) marker.addEventListener("gmp-dragend", () => {
          const at = marker.position as google.maps.LatLngLiteral | null;
          if (at) named.current(at.lat, at.lng, (np) => live.current.edit?.move(i, np));
        });
        pins.push(marker);
      });
    }
  }, [map, sharp, places, routes, roadKey, pick, editable]);

  return (
    <div className="relative h-full w-full">
      <div className="h-full w-full bg-sunken">
        <div ref={box} className={`h-full w-full transition-opacity duration-300 ${sharp ? "" : "opacity-0"}`} role="region" aria-label={t.map.aria(label)} />
      </div>
      {(note || edit) && (
        <p className="pointer-events-none absolute bottom-14 lg:bottom-8 start-3 end-3 m-0 w-fit max-w-[calc(100%-24px)] rounded-full bg-raised px-4 py-2 text-sm font-semibold text-ink shadow-card" aria-live="polite">
          {note ?? (busy ? t.landing.finding : t.map.hint)}
        </p>
      )}
    </div>
  );
}
