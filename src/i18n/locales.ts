// Supported languages. Plain module (no "use client"), so the proxy, layouts and dictionaries can all import it.
export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const isLocale = (v: string | undefined): v is Locale => (LOCALES as readonly string[]).includes(v ?? "");
export const dirOf = (l: Locale) => (l === "ur" ? "rtl" : "ltr");
// Each language's name in itself, for the switcher.
export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ur: "اردو" };
// Whether a name is written the way the language is.
// ponytail: tells the language by its script, enough for English and Urdu; not for two languages sharing a script.
export const inScriptOf = (name: string, lang: string) => /\p{Script=Arabic}/u.test(name) === (lang === "ur");

// Rupee amounts use lakh grouping (1,00,000) in every language; Pakistani readers expect Latin digits.
export const num = (n: number) => Math.round(n).toLocaleString("en-IN");

// The dictionary with money in another currency. Rupees keep the dictionary's own "Rs 1,00,000" and lakh wording;
// other currencies use the platform's formatting, with cents only for small sums (a litre of fuel at $1.05).
// A currency we don't know shows plain numbers.
type Moneyed = { dateLocale: string; rs: (n: number) => string; lakh: (x: string) => string };
export function withCurrency<T extends Moneyed>(t: T, currency: string | null): T {
  if (currency === "PKR") return t;
  const fmt = (digits: number) => new Intl.NumberFormat(t.dateLocale, currency
    ? { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }
    : { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const whole = fmt(0), cents = fmt(2);
  return { ...t, rs: (n: number) => (Math.abs(n) < 100 && n % 1 ? cents : whole).format(n), lakh: () => "" };
}

// A text without its highlight marks (see Rich), for page descriptions and search engines.
export const plain = (text: string) => text.replaceAll("**", "");
