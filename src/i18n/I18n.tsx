"use client";
// The visitor's language for client components: const t = useT(); then t.landing.title, t.rs(1200)…
// t.rs shows money in the trip's currency, set by the nearest CurrencyProvider (rupees without one).
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DICTS, type Dict } from "./index.ts";
import { DEFAULT_LOCALE, withCurrency, type Locale } from "./locales.ts";

const Ctx = createContext<{ locale: Locale; t: Dict }>({ locale: DEFAULT_LOCALE, t: DICTS[DEFAULT_LOCALE] });
const Currency = createContext<string | null>("PKR");

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Ctx value={{ locale, t: DICTS[locale] }}>{children}</Ctx>;
}

export function CurrencyProvider({ currency, children }: { currency: string | null; children: ReactNode }) {
  return <Currency value={currency}>{children}</Currency>;
}

export const useT = () => {
  const { t } = useContext(Ctx);
  const currency = useContext(Currency);
  return useMemo(() => withCurrency(t, currency), [t, currency]);
};
export const useLocale = () => useContext(Ctx).locale;
