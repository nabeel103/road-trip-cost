// The frame of every page but the app itself: header, heading, opening answer, and links to the other pages.
// Plain module: no client code.
import Link from "next/link";
import type { ReactNode } from "react";
import { DICTS } from "@/i18n/index.ts";
import { LANGUAGE_NAMES, LOCALES, type Locale } from "@/i18n/locales.ts";
import { JsonLd } from "./JsonLd";
import { Rich } from "./Rich";
import { PILL, PLATE } from "./styles";

const H2 = "font-display text-2xl font-extrabold tracking-tight m-0";

export function PageShell({ lang, path, title, intro, graph, children }: { lang: Locale; path: string; title: string; intro: string; graph?: object[]; children: ReactNode }) {
  const t = DICTS[lang];
  return (
    <div className="min-h-screen flex flex-col">
      {graph && <JsonLd graph={graph} />}
      <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
        <Link href={`/${lang}`} className={PLATE}>{t.appName}</Link>
        <nav aria-label={t.languageLabel} className="ms-auto flex gap-1">
          {LOCALES.filter((l) => l !== lang).map((l) => <Link key={l} href={`/${l}${path}`} lang={l} className={PILL}>{LANGUAGE_NAMES[l]}</Link>)}
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-10 p-4 py-8 sm:p-8">
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-balance m-0">{title}</h1>
          <p className="m-0 text-muted"><Rich>{intro}</Rich></p>
        </div>
        {children}
      </main>
      <footer className="border-t border-line bg-surface px-4 py-4 sm:px-8"><PageLinks lang={lang} not={[path]} /></footer>
    </div>
  );
}

// not: pages left out (the one it is on, or those linked close by).
export function PageLinks({ lang, not }: { lang: Locale; not: string[] }) {
  const t = DICTS[lang];
  const pages = { "/motorway-tolls": t.pages.tolls, "/petrol-price": t.pages.fuel, "/sources": t.sources.link, "/about": t.pages.about, "/privacy": t.privacy };
  return (
    <nav aria-label={t.pages.label} className="flex flex-wrap gap-x-6">
      {Object.entries(pages).filter(([path]) => !not.includes(path)).map(([path, name]) => (
        <Link key={path} href={`/${lang}${path}`} className="inline-flex min-h-11 items-center font-semibold text-brand underline">{name}</Link>
      ))}
    </nav>
  );
}

export const PlanButton = ({ lang }: { lang: Locale }) => (
  <Link href={`/${lang}`} className="self-start inline-flex min-h-11 items-center rounded-full bg-go px-6 font-bold text-ink no-underline transition hover:bg-go-strong">{DICTS[lang].sources.back}</Link>
);

export const TextSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-3"><h2 className={H2}>{title}</h2>{children}</section>
);

export const Paragraph = ({ children }: { children: string }) => <p className="m-0 text-muted"><Rich>{children}</Rich></p>;

// First cell of each row is its heading. Scrolls sideways on a narrow phone; focusable, so the keyboard can scroll it too.
export function Table({ title, note, cols, rows }: { title: string; note: string; cols: string[]; rows: string[][] }) {
  return (
    <TextSection title={title}>
      <Paragraph>{note}</Paragraph>
      <div className="overflow-x-auto rounded-2xl border border-line bg-raised" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full border-collapse text-start">
          <thead><tr>{cols.map((c) => <th key={c} scope="col" className="px-4 py-3 text-start text-sm font-semibold text-muted">{c}</th>)}</tr></thead>
          <tbody className="tabular">
            {rows.map(([head, ...cells]) => (
              <tr key={head} className="border-t border-line">
                <th scope="row" className="min-w-36 px-4 py-3 text-start font-semibold">{head}</th>
                {cells.map((c, i) => <td key={i} className="px-4 py-3 whitespace-nowrap">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </TextSection>
  );
}
