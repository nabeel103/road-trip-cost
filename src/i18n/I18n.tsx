"use client";
// The visitor's language for client components: const t = useT(); then t.landing.title, t.rs(1200)…
import { createContext, useContext, type ReactNode } from "react";
import { DICTS, type Dict } from "./index.ts";
import { DEFAULT_LOCALE, type Locale } from "./locales.ts";

const Ctx = createContext<{ locale: Locale; t: Dict }>({ locale: DEFAULT_LOCALE, t: DICTS[DEFAULT_LOCALE] });

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Ctx value={{ locale, t: DICTS[locale] }}>{children}</Ctx>;
}

export const useT = () => useContext(Ctx).t;
export const useLocale = () => useContext(Ctx).locale;
