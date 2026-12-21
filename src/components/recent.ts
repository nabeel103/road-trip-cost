"use client";
// Recent trips, kept on this device only (localStorage). Brings people back to a trip they already worked out.
import { useMemo, useSyncExternalStore } from "react";

export type RecentTrip = { q: string; label: string; perPerson: number };
const KEY = "ptc:recent-trips";
const MAX = 3;
const listeners = new Set<() => void>();

const valid = (r: unknown): r is RecentTrip =>
  !!r && typeof r === "object" && typeof (r as RecentTrip).q === "string" && typeof (r as RecentTrip).label === "string" &&
  Number.isFinite((r as RecentTrip).perPerson);

function parse(raw: string | null): RecentTrip[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter(valid).slice(0, MAX) : [];
  } catch {
    return []; // corrupted or edited by hand: start fresh
  }
}

const readRaw = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; // blocked storage (private mode)

// replaces: the link this trip was saved under before an edit, so an edit updates it instead of adding a copy.
export function saveRecent(trip: RecentTrip, replaces: string | null) {
  try {
    const list = [trip, ...parse(readRaw()).filter((r) => r.q !== trip.q && r.q !== replaces)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(list));
    listeners.forEach((l) => l());
  } catch { /* storage full or blocked: the trip still works, it just isn't remembered */ }
}

function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("storage", l); // other tabs
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
}

export function useRecentTrips(): RecentTrip[] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  return useMemo(() => parse(raw), [raw]);
}
