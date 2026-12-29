"use client";
// Recent trips, kept on this device only (localStorage). Brings people back to a trip they already worked out.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/locales.ts";
import { refreshRecent } from "./placeNames";

// perPerson: null = priced wrongly before (see refreshRecent), so no amount is shown.
// lang: the page language its place names were last checked for; missing on older ones.
export type RecentTrip = { q: string; label: string; perPerson: number | null; lang?: string };
const KEY = "ptc:recent-trips";
const MAX = 3;
const listeners = new Set<() => void>();

const valid = (r: unknown): r is RecentTrip =>
  !!r && typeof r === "object" && typeof (r as RecentTrip).q === "string" && typeof (r as RecentTrip).label === "string" &&
  ((r as RecentTrip).perPerson === null || Number.isFinite((r as RecentTrip).perPerson));

function parse(raw: string | null): RecentTrip[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter(valid).slice(0, MAX) : [];
  } catch {
    return []; // corrupted or edited by hand: start fresh
  }
}

const readRaw = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; // blocked storage (private mode)

function write(list: RecentTrip[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    listeners.forEach((l) => l());
  } catch { /* storage full or blocked: the trip still works, it just isn't remembered */ }
}

// replaces: the link this trip was saved under before an edit, so an edit updates it instead of adding a copy.
export const saveRecent = (trip: RecentTrip, replaces: string | null) =>
  write([trip, ...parse(readRaw()).filter((r) => r.q !== trip.q && r.q !== replaces)]);

function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("storage", l); // other tabs
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
}

// Trips saved on the other language's page, with this page's names. Kept in this tab, never saved: two tabs in two
// languages would rewrite each other's names for ever.
const renamed = new Map<string, RecentTrip>();
const checking = new Set<string>(); // one check at a time per trip; one that failed is not tried again this visit

export function useRecentTrips(lang: Locale): RecentTrip[] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const saved = useMemo(() => parse(raw), [raw]);
  const [, found] = useState(0);
  useEffect(() => {
    for (const r of saved) {
      const key = `${lang} ${r.q}`;
      if (r.lang === lang || checking.has(key)) continue;
      checking.add(key);
      refreshRecent(r, lang).then((n) => { renamed.set(key, n); found((x) => x + 1); }, () => { /* place search down: the names stay as saved */ });
    }
  }, [saved, lang]);
  // A trip saved once in each language is one trip here.
  const shown = saved.map((r) => renamed.get(`${lang} ${r.q}`) ?? r);
  return shown.filter((r, i) => shown.findIndex((o) => o.q === r.q) === i);
}
