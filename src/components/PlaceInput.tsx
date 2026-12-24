"use client";
// Place search box (ARIA combobox). Suggestions come from /api/places (Google Places), named in the page's language.
import { useEffect, useId, useRef, useState } from "react";
import { NO_PLACE, hasPlace, type Place } from "@/lib/data.ts";
import type { Suggestion } from "@/lib/places.ts";
import type { ErrorKey } from "@/lib/input.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";

const DEBOUNCE_MS = 250;
const newSession = () => crypto.randomUUID();

export function PlaceInput({ label, value, onChange }: { label: string; value: Place; onChange: (p: Place) => void }) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState(value.name);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unpicked, setUnpicked] = useState(false); // typed something, left without choosing a place
  // The place can also change from outside (a share link, a pin on the map): show its name. Cleared by typing
  // (below), it leaves the text alone.
  const [shown, setShown] = useState(value);
  if (value !== shown) { setShown(value); if (hasPlace(value)) { setText(value.name); setUnpicked(false); setError(null); } }
  const input = useRef<HTMLInputElement>(null);
  // The browser stops the form at a box with text but no place, so a half-typed stop is never dropped unnoticed.
  useEffect(() => { input.current?.setCustomValidity(text.trim() && !hasPlace(value) ? t.place.choose : ""); }, [text, value, t]);
  const session = useRef(""); // created on first search, in the browser (not during prerender)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);
  const picking = useRef(false); // a place is chosen and its details are on the way: leaving the box is no mistake

  // An answer can come after other places changed: it goes to the list as it is then, not as it was when asked for.
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  // A box taken away (its stop removed, or the places reordered) must not write its answer into another row.
  useEffect(() => () => { clearTimeout(timer.current); inflight.current?.abort(); }, []);

  const api = async (params: Record<string, string>) => {
    inflight.current?.abort();
    inflight.current = new AbortController();
    session.current ||= newSession();
    const res = await fetch(`/api/places?${new URLSearchParams({ ...params, session: session.current, lang: locale })}`, { signal: inflight.current.signal });
    const data = await res.json();
    if (!res.ok) throw new Error(t.errors[data.error as ErrorKey] ?? t.errors.placesDown);
    return data;
  };

  const search = (q: string) => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setItems([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      try {
        const { suggestions } = await api({ q });
        setItems(suggestions);
        setActive(suggestions.length ? 0 : -1);
        setOpen(true);
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      }
    }, DEBOUNCE_MS);
  };

  const pick = async (s: Suggestion) => {
    picking.current = true;
    setOpen(false);
    setText(s.main);
    setUnpicked(false);
    setError(null);
    try {
      const { place } = await api({ id: s.id });
      session.current = newSession(); // a session ends with the details call
      setError(null);
      latest.current(place);
      setText(place.name);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
    picking.current = false;
  };

  // The text no longer names the place chosen before, so that place is dropped: the trip never holds a place
  // other than the one on screen.
  const type = (q: string) => { setText(q); setUnpicked(false); setError(null); if (hasPlace(value)) onChange(NO_PLACE); search(q); };
  const problem = error ?? (unpicked ? t.place.choose : null);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && items.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % items.length); }
    else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); }
    else if (e.key === "Enter" && open && items[active]) { e.preventDefault(); pick(items[active]); }
    else if (e.key === "Escape") { setOpen(false); }
  };

  return (
    <div className="relative flex flex-col gap-1.5 flex-[1_1_160px] min-w-0">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={problem ? `${id}-err` : undefined}
        autoComplete="off"
        className="min-h-13 rounded-xl border-[1.5px] border-line-strong bg-raised px-3 text-[17px] font-medium"
        value={text}
        placeholder={t.place.placeholder}
        onChange={(e) => type(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={onKeyDown}
        onBlur={() => { setOpen(false); setUnpicked(!picking.current && !!text.trim() && !hasPlace(value)); }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={t.place.suggestions(label)}
          className="absolute top-full mt-1 inset-x-0 z-20 rounded-xl border border-line bg-raised shadow-card max-h-72 overflow-auto p-1 m-0 list-none">
          {items.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t.place.none}</li>}
          {items.map((s, i) => (
            <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} onMouseEnter={() => setActive(i)}
              className={`px-3 py-2 rounded-lg cursor-pointer min-h-11 flex flex-col justify-center ${i === active ? "bg-brand-soft" : ""}`}>
              <span className="font-medium">{s.main}</span>
              {s.secondary && <span className="text-xs text-muted">{s.secondary}</span>}
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-danger">
          <span id={`${id}-err`} role="alert">{problem}</span>
          {error && <button type="button" className="min-h-11 px-1 font-semibold underline" onClick={() => { setError(null); input.current?.focus(); search(text); }}>{t.error.retry}</button>}
        </span>
      )}
    </div>
  );
}
