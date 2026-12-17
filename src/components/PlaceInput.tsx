"use client";
// Place search box (ARIA combobox). Suggestions come from /api/places: Google Places when configured, else the city list.
import { useId, useRef, useState } from "react";
import type { Place } from "@/lib/data.ts";
import type { Suggestion } from "@/lib/places.ts";
import type { ErrorKey } from "@/lib/input.ts";
import { useT } from "@/i18n/I18n.tsx";

const DEBOUNCE_MS = 250;
const newSession = () => crypto.randomUUID();

export function PlaceInput({ label, value, onChange }: { label: string; value: Place; onChange: (p: Place) => void }) {
  const t = useT();
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState(value.name);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef(""); // created on first search, in the browser (not during prerender)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);

  const api = async (params: Record<string, string>) => {
    inflight.current?.abort();
    inflight.current = new AbortController();
    session.current ||= newSession();
    const res = await fetch(`/api/places?${new URLSearchParams({ ...params, session: session.current })}`, { signal: inflight.current.signal });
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
    setOpen(false);
    setText(s.main);
    try {
      const { place } = await api({ id: s.id });
      session.current = newSession(); // a session ends with the details call
      setError(null);
      onChange(place);
      setText(place.name);
    } catch (e) {
      if ((e as Error).name !== "AbortError") { setError((e as Error).message); setText(value.name); }
    }
  };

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
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        autoComplete="off"
        className="min-h-13 rounded-xl border-[1.5px] border-line-strong bg-raised px-3 text-[17px] font-medium"
        value={text}
        placeholder={t.place.placeholder}
        onChange={(e) => { setText(e.target.value); search(e.target.value); }}
        onFocus={(e) => e.target.select()}
        onKeyDown={onKeyDown}
        onBlur={() => { setOpen(false); if (text !== value.name) setText(value.name); }}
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
      {error && <span id={`${id}-err`} className="text-xs text-danger" role="alert">{error}</span>}
    </div>
  );
}
