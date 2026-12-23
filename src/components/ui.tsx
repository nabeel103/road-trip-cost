"use client";
// Small UI kit built from the Road Trip Cost design system.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import type { Category, CostLine, Trust } from "@/lib/cost.ts";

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
  hire: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M3.5 10.5c5-2 12-2 17 0M10 13.5 6 20M14 13.5l4 6.5" /></>,
  parking: <><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" /></>,
  other: <><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></>,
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

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet"; size?: "md" | "lg"; icon?: string; block?: boolean };
export function Button({ variant = "primary", size = "md", icon, block, className = "", children, ...rest }: BtnProps) {
  const v = {
    primary: "bg-brand text-on-brand hover:bg-brand-strong",
    secondary: "bg-raised text-ink border-[1.5px] border-line-strong hover:border-brand",
    quiet: "text-brand hover:bg-brand-soft",
  }[variant];
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition active:scale-[.98] disabled:opacity-50 ${size === "lg" ? "min-h-14 px-6 text-[17px]" : "min-h-12 px-5 text-[15px]"} ${block ? "w-full" : ""} ${v} ${className}`}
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
      className={`min-h-12 rounded-xl px-4 text-sm font-semibold border-[1.5px] transition ${selected ? "bg-brand-soft border-brand text-brand-strong" : "bg-raised border-line-strong text-ink hover:border-brand"}`}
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
        <span className="font-display text-xl font-bold tabular whitespace-nowrap" aria-hidden="true">{format(value)}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={commit} onKeyUp={commit}
        className="w-full h-11 cursor-pointer accent-[var(--brand)]"
      />
      <span className="flex justify-between text-xs text-muted tabular" aria-hidden="true"><span>{format(min)}</span><span>{format(max)}</span></span>
    </label>
  );
}

export function Stepper({ label, sub, value, min, max, onChange }: { label: string; sub?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-4 py-2">
      <div className="flex-1 min-w-0">
        <div className="font-semibold">{label}</div>
        {sub && <div className="text-sm text-muted">{sub}</div>}
      </div>
      <button className="size-12 rounded-full border-[1.5px] border-line-strong grid place-items-center disabled:opacity-40" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={t.stepper.fewer(label)}>
        <Icon name="minus" />
      </button>
      <span className="w-10 text-center font-display text-2xl font-bold tabular" aria-live="polite">{value}</span>
      <button className="size-12 rounded-full border-[1.5px] border-line-strong grid place-items-center disabled:opacity-40" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t.stepper.more(label)}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

// A money amount typed by the traveller. Saved as they type, once it is in range; empty = null (not given).
export function NumberField({ label, sub, prefix, value, min, max, step = "any", onCommit }: {
  label: string; sub: string; prefix?: string | null; value: number | null; min: number; max: number; step?: number | "any"; onCommit: (n: number | null) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{sub}</span>
      </span>
      <span className="flex items-center gap-1">
        {prefix && <span className="text-muted">{prefix}</span>}
        <input type="number" inputMode="decimal" min={min} max={max} step={step} defaultValue={value ?? ""} placeholder="0"
          className="w-28 min-h-12 rounded-xl border-[1.5px] border-line-strong bg-surface px-3 text-end text-[17px] tabular"
          onChange={(e) => {
            const raw = e.target.value.trim(), n = Number(raw);
            if (!raw) onCommit(null);
            else if (Number.isFinite(n) && n >= min && n <= max && n !== value) onCommit(n);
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
  return <span className={`inline-flex rounded-lg px-2 py-0.5 text-xs font-medium ${TRUST_CLASS[kind]}`}>{t.trust[kind]}</span>;
}

const CAT: Record<Category, string> = { fuel: "var(--cat-fuel)", toll: "var(--cat-toll)", hire: "var(--cat-hire)", food: "var(--cat-food)", stay: "var(--cat-stay)", parking: "var(--cat-parking)", other: "var(--cat-other)" };

export function CostRow({ line, label, detail, source }: { line: CostLine; label: string; detail: string; source?: string }) {
  const t = useT();
  return (
    <div className="flex items-start gap-3 py-3 border-b border-line last:border-0">
      <span className="size-10 rounded-xl grid place-items-center flex-none" style={{ background: `color-mix(in srgb, ${CAT[line.category]} 16%, transparent)`, color: line.category === "food" ? "var(--saffron-ink)" : CAT[line.category] }}>
        <Icon name={line.category} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="font-semibold">{label}</div>
        <div className="text-sm text-muted">{detail}</div>
        {source && <div className="text-xs text-muted mt-0.5">{t.cost.source(source)}</div>}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="text-[17px] font-medium tabular">{line.amount ? t.rs(line.amount) : t.cost.add}</span>
        <TrustBadge kind={line.trust} />
      </div>
    </div>
  );
}

export function BreakdownBar({ lines }: { lines: CostLine[] }) {
  const t = useT();
  const total = lines.reduce((a, l) => a + l.amount, 0) || 1;
  const shown = lines.filter((l) => l.amount > 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3 rounded-full overflow-hidden bg-sunken" role="img" aria-label={shown.map((l) => `${t.categories[l.category]} ${Math.round((l.amount / total) * 100)}%`).join(t.listSep)}>
        {shown.map((l) => <span key={l.category} style={{ width: `${(l.amount / total) * 100}%`, background: CAT[l.category] }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-muted">
        {shown.map((l) => (
          <li key={l.category} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: CAT[l.category] }} />
            {t.categories[l.category]} {Math.round((l.amount / total) * 100)}%
          </li>
        ))}
      </ul>
    </div>
  );
}

// Counts to a new value over 300 ms so people see the effect of a change. Swaps in place when motion is reduced.
function useCountUp(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300;
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = duration ? Math.min(1, (now - start) / duration) : 1;
      setShown(a + (value - a) * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

export function TotalCard({ total, range, perPerson, travellers, children }: { total: number; range: [number, number]; perPerson: number; travellers: number; children?: ReactNode }) {
  const shown = useCountUp(total);
  const t = useT();
  return (
    <section className="rounded-3xl bg-raised border border-line p-5 shadow-card flex flex-col gap-3" aria-label={t.total.aria}>
      <span className="text-sm font-semibold text-muted">{t.total.estimated}</span>
      <div>
        <span className="font-display text-[44px] leading-[48px] font-bold tracking-tight tabular border-b-4 border-saffron">{t.rs(shown)}</span>
      </div>
      <span className="text-sm text-muted">
        {t.total.likely(t.rs(range[0]), t.rs(range[1]))}{lakh(t, total) ? `, ${lakh(t, total)}` : ""}
      </span>
      <div className="rounded-2xl bg-brand-soft px-4 py-3">
        <span className="font-display text-2xl font-bold tabular">{t.rs(perPerson)}</span>
        <span className="text-muted">{t.total.perPerson(travellers)}</span>
      </div>
      {children && <div className="flex flex-wrap gap-2 pt-1">{children}</div>}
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
