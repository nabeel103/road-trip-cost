// Supported languages. Plain module (no "use client"), so the proxy, layouts and dictionaries can all import it.
export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const isLocale = (v: string | undefined): v is Locale => (LOCALES as readonly string[]).includes(v ?? "");
export const dirOf = (l: Locale) => (l === "ur" ? "rtl" : "ltr");
// Each language's name in itself, for the switcher.
export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ur: "اردو" };

// Rupee amounts use lakh grouping (1,00,000) in every language; Pakistani readers expect Latin digits.
export const num = (n: number) => Math.round(n).toLocaleString("en-IN");
