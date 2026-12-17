// All dictionaries by locale. Plain module: server layouts and the client provider both read it.
import { en, type Dict } from "./en.ts";
import { ur } from "./ur.ts";
import type { Locale } from "./locales.ts";

export type { Dict };
// ponytail: both dictionaries ship to the browser (a few KB each); load per locale if many languages are added.
export const DICTS: Record<Locale, Dict> = { en, ur };
