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

export type MapEdit = { add: (p: Place) => void; move: (i: number, p: Place) => void; canAdd: boolean };
type Props = { places: Place[]; routes: LatLng[][]; pick: number; onPick?: (i: number) => void; edit?: MapEdit; label: string };

// Colours as the page's (the map can't read CSS variables).
const PICKED = "#0e5a43", OTHER = "#8a9690", START = "#0e5a43", END = "#c2552d", STOP = "#ffffff";

export function LiveMap({ places, routes, pick, onPick, edit, label }: Props) {
  const t = useT(), locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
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
    let gone = false;
    loadMaps(locale).then(() => {
      if (gone || !box.current || !google.maps.marker) return;
      const m = new google.maps.Map(box.current, {
        mapId: MAP_ID, center: { lat: 30, lng: 70 }, zoom: 5, clickableIcons: false,
        gestureHandling: "cooperative", streetViewControl: false, mapTypeControl: false,
      });
      m.addListener("click", (e: google.maps.MapMouseEvent) => {
        const { edit, t } = live.current;
        if (!edit || !e.latLng) return;
        if (!edit.canAdd) { setNote(t.map.full(LIMITS.stops.max)); return; }
        named.current(e.latLng.lat(), e.latLng.lng(), (p) => live.current.edit?.add(p));
      });
      setMap(m);
    }).catch(markMapsBroken);
    return () => { gone = true; };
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
      map.fitBounds(b, 48);
    } catch { markMapsBroken(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);

  // Roads and pins, redrawn whenever anything shown changes.
  const editable = !!edit;
  useEffect(() => {
    if (!map) return;
    const lines: google.maps.Polyline[] = [], pins: google.maps.marker.AdvancedMarkerElement[] = [];
    const clear = () => { for (const l of lines) l.setMap(null); for (const m of pins) m.map = null; };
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
      const last = places.length - 1;
      places.forEach((p, i) => {
        const end = i === 0 || i === last;
        const pin = new google.maps.marker.PinElement({
          glyphText: i === 0 ? "A" : i === last ? "B" : String(i), glyphColor: end ? "#fff" : PICKED,
          background: i === 0 ? START : i === last ? END : STOP, borderColor: end ? "#fff" : PICKED,
        });
        const marker = new google.maps.marker.AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, title: p.name, content: pin, gmpDraggable: editable, zIndex: 3 });
        if (editable) marker.addListener("dragend", () => {
          const at = marker.position as google.maps.LatLngLiteral | null;
          if (at) named.current(at.lat, at.lng, (np) => live.current.edit?.move(i, np));
        });
        pins.push(marker);
      });
    }
  }, [map, places, routes, pick, editable]);

  return (
    <div className="relative h-full w-full">
      <div ref={box} className="h-full w-full" role="region" aria-label={t.map.aria(label)} />
      {(note || edit) && (
        <p className="pointer-events-none absolute bottom-3 start-3 end-3 m-0 w-fit max-w-[calc(100%-24px)] rounded-full bg-raised/95 px-3 py-1.5 text-xs text-muted shadow-[var(--shadow-card)]" aria-live="polite">
          {note ?? t.map.hint}
        </p>
      )}
    </div>
  );
}
