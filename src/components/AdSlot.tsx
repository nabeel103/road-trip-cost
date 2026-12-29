"use client";
// One ad. Google's script loads only when an ad is about to scroll into view, so the first screen never waits for it, and
// the ad's height is held from the start, so nothing jumps when it arrives.
import { useEffect, useRef, useState } from "react";
import { ADSENSE_CLIENT, AD_SLOTS } from "@/lib/ads.ts";
import { useT } from "@/i18n/I18n.tsx";

declare global { interface Window { adsbygoogle?: object[] } }

let script: Promise<void> | undefined;
const loadScript = () => (script ??= new Promise((resolve, reject) => {
  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
  s.onload = () => resolve();
  s.onerror = reject;
  document.head.append(s);
}));

export function AdSlot({ at }: { at: keyof typeof AD_SLOTS }) {
  const t = useT(), slot = AD_SLOTS[at];
  const box = useRef<HTMLElement>(null);
  const [blocked, setBlocked] = useState(false); // an ad blocker, or offline: no empty box
  useEffect(() => {
    if (!box.current) return;
    let gone = false;
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      // push() fills the first empty ad on the page: keep to one ad a screen.
      loadScript().then(() => { if (!gone) (window.adsbygoogle ??= []).push({}); }).catch(() => { if (!gone) setBlocked(true); });
    }, { rootMargin: "300px" });
    near.observe(box.current);
    return () => { gone = true; near.disconnect(); };
  }, []);
  if (!ADSENSE_CLIENT || !slot || blocked) return null;
  return (
    <aside ref={box} aria-label={t.ad} className="flex w-full flex-col gap-1 has-[ins[data-ad-status=unfilled]]:hidden">
      <span className="text-xs text-muted">{t.ad}</span>
      {/* AdSense wants an exact size as inline CSS, without data-ad-format. */}
      <ins className="adsbygoogle" style={{ display: "block", width: "100%", height: 280 }} data-ad-client={ADSENSE_CLIENT} data-ad-slot={slot} />
    </aside>
  );
}
