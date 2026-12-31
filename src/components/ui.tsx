"use client";
// Small UI kit built from the Road Trip Cost design system.
import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { Category, CostLine, Trust } from "@/lib/cost.ts";
import type { FuelPrice } from "@/lib/data.ts";

// Keyboard for a role="radiogroup" (WAI-ARIA radio pattern): arrows move the choice, Tab leaves the group.
// Put on the group's onKeyDown; give each radio tabIndex={selected ? 0 : -1}. Left/right follow the reading direction.
const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
export function radioKeys(e: KeyboardEvent<HTMLElement>) {
  let d = STEP[e.key];
  if (!d) return;
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && getComputedStyle(e.currentTarget).direction === "rtl") d = -d;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const i = radios.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const next = radios[(i + d + radios.length) % radios.length];
  next.focus();
  next.click();
}
import { useT } from "@/i18n/I18n.tsx";
import { lakh } from "./format";

const ICONS: Record<string, ReactNode> = {
  fuel: <><path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15" /><path d="M3 20h12M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3" /><path d="M7 8h4" /></>,
  toll: <><path d="M4 20V6M4 9h16" /><path d="M8 9l2-3M13 9l2-3M18 9l2-3" /></>,
  food: <><path d="M7 3v8a2 2 0 0 0 2 2v8M7 3v5M11 3v5a2 2 0 0 1-2 2" /><path d="M17 21V3c-2 1-3 4-3 7h3" /></>,
  stay: <><path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="1.5" /></>,
  rental: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M3.5 10.5c5-2 12-2 17 0M10 13.5 6 20M14 13.5l4 6.5" /></>,
  parking: <><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" /></>,
  other: <><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></>,
  navigate: <path d="M20 4 4 11l7 2 2 7z" />,
  locate: <><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></>,
  home: <><path d="M4 11l8-7 8 7v9H4z" /><path d="M10 20v-6h4v6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  share: <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13 7l4 4" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  down: <path d="M6 9l6 6 6-6" />,
  grip: <>{[6, 12, 18].flatMap((y) => [9, 15].map((x) => <circle key={`${x}/${y}`} cx={x} cy={y} r="1" fill="currentColor" />))}</>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  alert: <><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v5M12 18h.01" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  download: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
};

// Direction icons point the other way in right-to-left languages.
const MIRRORED = new Set(["back"]);

export function Icon({ name, size = 20 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${MIRRORED.has(name) ? "rtl:-scale-x-100" : ""}`}>
      {ICONS[name]}
    </svg>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" | "ghost"; size?: "md" | "lg"; icon?: string; block?: boolean };
export function Button({ variant = "primary", size = "md", icon, block, className = "", children, ...rest }: BtnProps) {
  const v = {
    primary: "bg-go text-ink hover:bg-go-strong disabled:bg-sunken disabled:text-muted",
    secondary: "bg-raised text-ink border-[1.5px] border-line-strong hover:border-brand hover:bg-brand-soft disabled:opacity-50",
    quiet: "text-brand hover:bg-brand-soft",
    ghost: "bg-white/12 text-on-brand hover:bg-white/25", // on petrol
  }[variant];
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap transition enabled:active:scale-[.97] ${size === "lg" ? "min-h-14 px-7 text-lg" : "min-h-12 px-5 text-[15px]"} ${block ? "w-full" : ""} ${v} ${className}`}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function Chip({ selected, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      {...rest}
      aria-pressed={selected}
      className="choice min-h-12 rounded-full border-[1.5px] border-line-strong bg-raised px-4 text-sm font-bold hover:border-brand"
    >
      {children}
    </button>
  );
}

// Native range input: keyboard, touch and screen readers work out of the box.
// onChange fires while dragging (live total); onCommit fires on release (save to the share link).
export function Slider({ label, sub, value, min, max, step, format, onChange, onCommit }: {
  label: string; sub?: string; value: number; min: number; max: number; step: number;
  format: (n: number) => string; onChange: (n: number) => void; onCommit?: (n: number) => void;
}) {
  const commit = (e: { currentTarget: HTMLInputElement }) => onCommit?.(Number(e.currentTarget.value));
  return (
    <label className="flex flex-col gap-2">
      <span className="flex items-baseline justify-between gap-3">
        <span>
          <span className="block font-semibold">{label}</span>
          {sub && <span className="block text-sm text-muted">{sub}</span>}
        </span>
        <span className="font-display text-xl font-extrabold tabular whitespace-nowrap" aria-hidden="true">{format(value)}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={commit} onKeyUp={commit}
        className="road-range w-full" style={{ "--at": `${((value - min) / (max - min || 1)) * 100}%` } as CSSProperties}
      />
      <span className="flex justify-between text-xs text-muted tabular" aria-hidden="true"><span>{format(min)}</span><span>{format(max)}</span></span>
    </label>
  );
}

export function Stepper({ label, sub, value, min, max, onChange }: { label: string; sub?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-4 max-[380px]:gap-2 py-2">
      <div className="flex-1 min-w-0">
        <div className="font-semibold">{label}</div>
        {sub && <div className="text-sm text-muted">{sub}</div>}
      </div>
      <button className="size-13 max-[380px]:size-11 flex-none rounded-full bg-brand-soft text-brand grid place-items-center transition hover:bg-brand hover:text-on-brand active:scale-90 disabled:opacity-40 disabled:pointer-events-none" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={t.stepper.fewer(label)}>
        <Icon name="minus" />
      </button>
      <span className="min-w-10 text-center text-4xl font-extrabold" aria-live="polite"><Odometer text={String(value)} /></span>
      <button className="size-13 max-[380px]:size-11 flex-none rounded-full bg-brand-soft text-brand grid place-items-center transition hover:bg-brand hover:text-on-brand active:scale-90 disabled:opacity-40 disabled:pointer-events-none" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t.stepper.more(label)}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

// A money amount typed by the traveller. Saved as they type, once it is in range; empty = null (not given).
// usual: the figure used while the box is empty, shown in it.
export function NumberField({ label, sub, prefix, value, usual = 0, min, max, step = "any", onCommit }: {
  label: string; sub: string; prefix?: string | null; value: number | null; usual?: number; min: number; max: number; step?: number | "any"; onCommit: (n: number | null) => void;
}) {
  const t = useT();
  const [bad, setBad] = useState(false); // outside min and max: not used, and said so
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{sub}</span>
        {bad && <span role="alert" className="block text-sm text-danger">{t.outOfRange(min.toLocaleString("en"), max.toLocaleString("en"))}</span>}
      </span>
      <span className="flex items-center gap-1">
        {prefix && <span className="text-muted">{prefix}</span>}
        <input type="number" inputMode="decimal" min={min} max={max} step={step} defaultValue={value ?? ""} placeholder={String(usual)} aria-invalid={bad}
          className="w-28 min-h-12 rounded-xl border-[1.5px] border-line-strong bg-surface px-3 text-end text-[17px] tabular"
          onWheel={(e) => e.currentTarget.blur()} // scrolling the page must not change the number
          onChange={(e) => {
            const raw = e.target.value.trim(), n = Number(raw);
            const outside = raw !== "" && !(n >= min && n <= max);
            setBad(outside);
            if (!raw || outside) onCommit(null);
            else if (n !== value) onCommit(n);
          }} />
      </span>
    </label>
  );
}

const TRUST_CLASS: Record<Trust, string> = {
  verified: "bg-brand-soft text-brand-strong",
  live: "bg-info-soft text-info",
  estimate: "bg-saffron-soft text-saffron-ink",
  yours: "bg-sunken text-muted",
};
export function TrustBadge({ kind }: { kind: Trust }) {
  const t = useT();
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TRUST_CLASS[kind]}`}>{t.trust[kind]}</span>;
}

const CAT: Record<Category, string> = { fuel: "var(--cat-fuel)", toll: "var(--cat-toll)", rental: "var(--cat-rental)", food: "var(--cat-food)", stay: "var(--cat-stay)", parking: "var(--cat-parking)", other: "var(--cat-other)" };

export function CostRow({ line, label, detail, source }: { line: CostLine; label: string; detail: string; source?: string }) {
  const t = useT();
  return (
    <div className="flex items-start gap-3 py-3 border-b border-line last:border-0">
      <span className="size-11 rounded-full grid place-items-center flex-none" style={{ background: `color-mix(in srgb, ${CAT[line.category]} 20%, white)`, color: `color-mix(in srgb, ${CAT[line.category]} 55%, var(--ink))` }}>
        <Icon name={line.category} />
      </span>
      {/* The amount shares a line with the name only, so a long one never squeezes the details. */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">{label}</span>
          <span className="text-lg font-extrabold tabular whitespace-nowrap">{t.rs(line.amount)}</span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-muted">{detail}</div>
            {source && <div className="text-xs text-muted mt-0.5">{t.cost.source(source)}</div>}
          </div>
          <span className="flex-none"><TrustBadge kind={line.trust} /></span>
        </div>
      </div>
    </div>
  );
}

// A cost that is there is never "0%".
const share = (part: number, total: number) => (part / total < 0.005 ? "<1%" : `${Math.round((part / total) * 100)}%`);

export function BreakdownBar({ lines }: { lines: CostLine[] }) {
  const t = useT();
  const total = lines.reduce((a, l) => a + l.amount, 0) || 1;
  const shown = lines.filter((l) => l.amount > 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="grow flex h-11 gap-0.5 rounded-xl overflow-hidden" role="img" aria-label={shown.map((l) => `${t.categories[l.category]} ${share(l.amount, total)}`).join(t.listSep)}>
        {shown.map((l) => <span key={l.category} style={{ width: `${(l.amount / total) * 100}%`, background: CAT[l.category], transition: "width .5s" }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-muted">
        {shown.map((l) => (
          <li key={l.category} className="flex items-center gap-1.5">
            <span className="size-3 rounded-full" style={{ background: CAT[l.category] }} />
            {t.categories[l.category]} {share(l.amount, total)}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Text whose digits are wheels that roll to a new value, as on a car's odometer. Screen readers get the plain text.
export function Odometer({ text }: { text: string }) {
  // The wheels start at 0 and roll up to the first value.
  const [live, setLive] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setLive(true)); return () => cancelAnimationFrame(id); }, []);
  // Only the number is wheels: letters stay together as text, or joined scripts (Urdu) would fall apart.
  const wheels = (number: string) => [...number].map((c, i) => {
    const key = number.length - i; // counted from the end: a wheel stays the same wheel when a digit is added in front
    if (!/\d/.test(c)) return <span key={key}>{c}</span>;
    return (
      <span key={key} className="wheel">
        <span style={{ transform: `translateY(-${live ? Number(c) * 10 : 0}%)` }}>
          {Array.from({ length: 10 }, (_, d) => <span key={d}>{d}</span>)}
        </span>
      </span>
    );
  });
  return (
    <span>
      <span className="sr-only">{text}</span>
      <span className="tabular" aria-hidden="true">
        {text.split(/(\d(?:[\d.,]*\d)?)/).map((part, i) => (i % 2 ? <span key={i} className="odometer">{wheels(part)}</span> : part))}
      </span>
    </span>
  );
}

// The fuel as a petrol pump shows it: the money on the big wheels, then what it is made of.
// small: one strip, for the question that sets it.
// OpenVan's licence asks for a visible link beside its prices.
export const FuelCredit = ({ fuel }: { fuel?: FuelPrice | null }) => fuel?.average
  ? <>{" "}<a href={fuel.sourceUrl} target="_blank" rel="noopener noreferrer" className="-my-3.5 inline-flex min-h-11 items-center px-1 underline">{fuel.source}</a></> : null;

export function FuelPump({ label, amount, rows, small, children }: { label: string; amount: string; rows: [string, string][]; small?: boolean; children?: ReactNode }) {
  const t = useT(), name = <span className="flex items-center gap-2 font-bold"><Icon name="fuel" />{label}</span>;
  if (small) return (
    <div className="on-petrol flex flex-col gap-1 rounded-3xl bg-brand-strong px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">{name}<span className="font-display text-3xl font-extrabold tracking-tight text-go"><Odometer text={amount} /></span></div>
      <span className="text-sm text-muted tabular">{rows.map(([value]) => value).join(t.listSep)}{children && <>{t.listSep}{children}</>}</span>
    </div>
  );
  return (
    <div className="on-petrol flex flex-col gap-5 rounded-3xl bg-brand-strong p-6 sm:p-8">
      {name}
      <span className="font-display text-[clamp(2.75rem,12vw,4rem)] leading-none font-extrabold tracking-tight text-go xl:text-[5rem]"><Odometer text={amount} /></span>
      <div className="grid grid-cols-3 divide-x divide-line">
        {rows.map(([value, what]) => (
          <span key={what} className="flex flex-col px-3 first:ps-0 sm:px-5">
            <span className="font-bold tabular sm:text-lg">{value}</span><span className="text-xs text-muted">{what}</span>
          </span>
        ))}
      </div>
      {children && <span className="text-xs text-muted">{children}</span>}
    </div>
  );
}

// The whole trip under it, and each person's share.
export function TotalCard({ total, range, perPerson, travellers }: { total: number; range: [number, number]; perPerson: number; travellers: number }) {
  const t = useT();
  return (
    <section className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4" aria-label={t.total.aria}>
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-muted">{t.total.estimated}</span>
        <span className="font-display text-4xl leading-none font-extrabold tracking-tight sm:text-5xl"><Odometer text={t.rs(total)} /></span>
        <span className="text-sm text-muted">{t.total.likely(t.rs(range[0]), t.rs(range[1]))}{lakh(t, total) ? `, ${lakh(t, total)}` : ""}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-muted">{t.total.perPerson(travellers)}</span>
        <span className="font-display text-3xl leading-none font-extrabold tracking-tight"><Odometer text={t.rs(perPerson)} /></span>
      </div>
    </section>
  );
}

export function Notice({ tone, title, children }: { tone: "warning" | "danger" | "info"; title: string; children?: ReactNode }) {
  const cls = { warning: "bg-saffron-soft text-saffron-ink", danger: "bg-danger-soft text-danger", info: "bg-info-soft text-info" }[tone];
  return (
    <div className={`rounded-2xl px-4 py-3 flex gap-3 ${cls}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon name="alert" />
      <div>
        <div className="font-semibold">{title}</div>
        {children && <div className="text-sm text-ink mt-0.5">{children}</div>}
      </div>
    </div>
  );
}
