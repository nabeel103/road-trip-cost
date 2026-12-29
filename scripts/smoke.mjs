// Smoke test of the built app: starts `next start`, checks the pages and API answer as expected, stops it.
// Needs no keys or network: place search may say it is down, invalid trips are refused before routing.
// Run after `npm run build`: npm run smoke
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const PORT = 3456, BASE = `http://localhost:${PORT}`;
const server = spawn("npx", ["next", "start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "inherit"], detached: true });
const stop = () => { try { process.kill(-server.pid); } catch { /* already gone */ } };

async function ready() {
  for (let i = 0; i < 60; i++) {
    try { await fetch(`${BASE}/en`); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error("server did not start");
}

const checks = {
  "/ sends visitors to their language": async () => {
    const ur = await fetch(`${BASE}/?from=lahore`, { redirect: "manual", headers: { "accept-language": "ur-PK,ur;q=0.9" } });
    assert.equal(ur.status, 307);
    assert.equal(ur.headers.get("location"), "/ur?from=lahore"); // old share links keep their query
    const en = await fetch(BASE, { redirect: "manual" });
    assert.equal(en.headers.get("location"), "/en");
  },
  "/en and /ur render, Urdu right to left": async () => {
    assert.match(await (await fetch(`${BASE}/en`)).text(), /<html lang="en" dir="ltr"/);
    assert.match(await (await fetch(`${BASE}/ur`)).text(), /<html lang="ur" dir="rtl"/);
  },
  "unknown language is 404": async () => assert.equal((await fetch(`${BASE}/fr`)).status, 404),
  "security headers are set": async () => {
    const h = (await fetch(`${BASE}/en`)).headers;
    assert.equal(h.get("x-content-type-options"), "nosniff");
    assert.match(h.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  },
  "invalid trip is refused with error keys": async () => {
    const res = await fetch(`${BASE}/api/trip`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ travellers: 99 }) });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).errors.includes("travellers"));
  },
  "place search answers, or says it is down (no Google key)": async () => {
    const res = await fetch(`${BASE}/api/places?q=lah&session=smoke-test-1&lang=en`), data = await res.json();
    if (res.ok) assert.ok(Array.isArray(data.suggestions));
    else assert.deepEqual([res.status, data], [502, { error: "placesDown" }]);
  },
  "fuel prices load": async () => assert.ok((await (await fetch(`${BASE}/api/fuel`)).json()).fuel.length >= 2),
  "sources page shows the fuel price the app uses, with its link": async () => {
    const { fuel: [petrol] } = await (await fetch(`${BASE}/api/fuel`)).json();
    for (const l of ["en", "ur"]) {
      const html = await (await fetch(`${BASE}/${l}/sources`)).text();
      assert.ok(html.includes(String(petrol.price)) && html.includes(petrol.sourceUrl), l);
    }
  },
  "home page describes itself to search engines, in valid JSON": async () => {
    const html = await (await fetch(`${BASE}/ur`)).text();
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.deepEqual(data["@graph"].map((x) => x["@type"]), ["WebApplication", "FAQPage"]);
    assert.match(html, /hrefLang="x-default"/i);
  },
  "ads are all on or all off, and Google's script is never in the first HTML": async () => {
    const html = await (await fetch(`${BASE}/en`)).text(), ads = await fetch(`${BASE}/ads.txt`);
    const on = html.includes("google-adsense-account");
    assert.equal(ads.status, on ? 200 : 404);
    if (on) assert.match(await ads.text(), /^google\.com, pub-\d+, DIRECT, f08c47fec0942fa0$/m);
    assert.ok(!html.includes("adsbygoogle.js"));
    assert.equal((await (await fetch(`${BASE}/en/privacy`)).text()).includes("Google AdSense"), on);
  },
  "sitemap lists both languages": async () => {
    const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
    for (const l of ["en", "ur"]) assert.match(xml, new RegExp(`<loc>[^<]+/${l}</loc>`));
  },
  "a share link's preview image keeps every stop and the road picked": async () => {
    const q = "from=31.52,74.35,Lahore&to=33.68,73.04,Islamabad&stop=32.18,74.19,Gujranwala&stop=32.94,73.72,Jhelum&vehicle=sedan&travellers=4&nights=2&style=std&road=M-2";
    const html = await (await fetch(`${BASE}/en?${q}`, { headers: { "user-agent": "WhatsApp/2.0" } })).text();
    const image = html.match(/og:image" content="([^"]+)"/)?.[1].replaceAll("&amp;", "&");
    assert.ok(image, "no preview image");
    const sent = new URL(image).searchParams;
    assert.equal(sent.getAll("stop").length, 2);
    assert.equal(sent.get("road"), "M-2");
  },
};

let failed = 0;
try {
  await ready();
  for (const [name, check] of Object.entries(checks)) {
    try { await check(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
  }
} finally {
  stop();
}
process.exit(failed ? 1 : 0);
