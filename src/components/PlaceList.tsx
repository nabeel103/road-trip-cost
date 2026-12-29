"use client";
// The trip's places as one vertical list: the first is the start, the last the destination, the rest stops between.
// A row is moved by dragging its handle (mouse or touch), or with the up and down arrow keys on it. What each row
// is follows from where it stands.
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LIMITS, NO_PLACE, hasPlace, type Place } from "@/lib/data.ts";
import { movedPlace, tripStops } from "@/lib/trip.ts";
import type { TripInput } from "@/lib/input.ts";
import { useT } from "@/i18n/I18n.tsx";
import { Icon } from "./ui";
import { PlaceInput } from "./PlaceInput";

// i: the row held. to: where it would land. y: how far it has been pulled. Rows are measured once, when it is taken.
type Drag = { i: number; to: number; y: number; startY: number; centers: number[]; step: number };

// Where the place is on the trip: a ring at the start, a dot at a stop, a red pin at the end, the road between them.
function Marker({ kind, road }: { kind: "start" | "stop" | "end"; road: boolean }) {
  return (
    <span className="relative me-2 grid h-13 w-6 flex-none place-items-center" aria-hidden="true">
      {road && <span className="absolute left-1/2 top-[calc(50%+14px)] h-[calc(100%+12px)] w-1 -translate-x-1/2 rounded-full bg-[repeating-linear-gradient(180deg,var(--line-strong)_0_7px,transparent_7px_13px)]" />}
      <span className={kind === "start" ? "size-5 rounded-full border-[6px] border-brand" : kind === "stop" ? "size-3.5 rounded-full bg-go" : "size-5 -translate-y-0.5 rotate-45 rounded-full rounded-br-none border-[6px] border-trip"} />
    </span>
  );
}

export function PlaceList({ trip, update }: { trip: TripInput; update: (p: Partial<TripInput>) => void }) {
  const t = useT();
  const places = tripStops(trip), last = places.length - 1;
  const both = hasPlace(trip.from) && hasPlace(trip.to); // until then there is nothing to add to or reorder
  const label = (i: number) => (i === 0 ? t.landing.from : i === last ? t.landing.to : t.landing.stop(i));
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState("");
  // A search box keeps its own text, so after a move or a removal every box starts again from the place now in its
  // row. Adding a stop leaves the boxes alone: one may still be waiting for its place.
  const [moves, setMoves] = useState(0);
  // The destination's row stays the same row when a stop is added above it.
  const rowKey = (i: number) => (i === 0 ? "from" : i === last ? "to" : i);

  const move = (i: number, to: number) => {
    if (to === i || to < 0 || to > last) return false;
    update(movedPlace(trip, i, to));
    setMoves((n) => n + 1);
    setSaid(t.landing.moved(places[i].name || label(i), label(to)));
    return true;
  };
  const set = (i: number, p: Place) =>
    update(i === 0 ? { from: p } : i === last ? { to: p } : { stops: trip.stops.map((s, j) => (j === i - 1 ? p : s)) });

  const take = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !list.current) return;
    e.currentTarget.setPointerCapture(e.pointerId); // the moves keep coming when the finger leaves the handle
    const rows = [...list.current.children].map((r) => r.getBoundingClientRect());
    const gap = rows[1].top - rows[0].bottom;
    setDrag({ i, to: i, y: 0, startY: e.pageY, centers: rows.map((r) => r.top + r.height / 2), step: rows[i].height + gap });
  };
  const pull = (e: PointerEvent) => {
    if (!drag) return;
    const y = e.pageY - drag.startY, at = drag.centers[drag.i] + y;
    setDrag({ ...drag, y, to: drag.centers.filter((c, k) => k !== drag.i && c < at).length });
  };
  const drop = () => { if (drag) { setDrag(null); move(drag.i, drag.to); } };

  const onKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key === "Escape") { setDrag(null); return; }
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : i;
    if (to === i) return;
    e.preventDefault();
    // The keyboard stays with the place that moved.
    if (move(i, to)) list.current?.querySelectorAll<HTMLElement>("[data-handle]")[to]?.focus();
  };

  // The row each place would be in if the held one were let go now: its label says so while dragging.
  const slot = (k: number) => {
    if (!drag) return k;
    if (k === drag.i) return drag.to;
    return k > drag.i && k <= drag.to ? k - 1 : k < drag.i && k >= drag.to ? k + 1 : k;
  };
  // The held row follows the pointer; the rows it passes make room.
  const shift = (k: number) => {
    if (!drag) return 0;
    return k === drag.i ? drag.y : (slot(k) - k) * drag.step;
  };

  return (
    <div className="flex flex-col gap-2">
      <ol ref={list} aria-label={t.landing.places} className="m-0 flex list-none flex-col gap-4 p-0">
        {places.map((p, i) => (
          <li key={rowKey(i)} style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}
            className={`relative flex items-end gap-1 rounded-2xl ${drag?.i === i ? "z-10 bg-raised shadow-card" : drag ? "transition-transform" : ""}`}>
            <Marker kind={slot(i) === 0 ? "start" : slot(i) === last ? "end" : "stop"} road={!drag && i < last} />
            <PlaceInput key={moves} locate={i === 0} label={label(slot(i))} value={p} onChange={(next) => set(i, next)} />
            {i > 0 && i < last && (
              <button type="button" className="grid h-13 w-11 flex-none place-items-center rounded-xl text-muted hover:bg-sunken" aria-label={t.landing.removeStop(i)}
                onClick={() => { update({ stops: trip.stops.filter((_, j) => j !== i - 1) }); setMoves((n) => n + 1); }}>
                <Icon name="close" />
              </button>
            )}
            {(both || trip.stops.length > 0) && <button type="button" data-handle aria-label={t.landing.move(label(i))} title={t.landing.moveHint}
              onPointerDown={take(i)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={() => setDrag(null)} onKeyDown={onKey(i)}
              className={`-me-3 grid h-13 w-11 flex-none touch-none select-none place-items-center rounded-xl text-muted hover:bg-sunken ${drag?.i === i ? "cursor-grabbing" : "cursor-grab"}`}>
              <Icon name="grip" />
            </button>}
          </li>
        ))}
      </ol>
      <span className="sr-only" aria-live="polite">{said}</span>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        {both && trip.stops.length < LIMITS.stops.max && (
          <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand"
            onClick={() => update({ stops: [...trip.stops, NO_PLACE] })}>
            <Icon name="plus" size={16} /> {t.landing.addStop}
          </button>
        )}
        {places.filter(hasPlace).length > 1 && <span className="text-xs text-muted">{t.landing.moveHint}</span>}
      </div>
    </div>
  );
}
