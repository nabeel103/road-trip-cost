// Smoke test of the built app: starts `next start`, checks the pages and API answer as expected, stops it.
// Needs no keys or network: place search falls back to the city list, invalid trips are refused before routing.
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
  "place search falls back to the city list": async () => {
    const res = await fetch(`${BASE}/api/places?q=lah&session=smoke-test-1`);
    assert.equal(res.status, 200);
    assert.ok((await res.json()).suggestions.some((s) => s.main === "Lahore"));
  },
  "fuel prices load": async () => assert.ok((await (await fetch(`${BASE}/api/fuel`)).json()).fuel.length >= 2),
  "sitemap lists the route pages": async () => assert.match(await (await fetch(`${BASE}/sitemap.xml`)).text(), /\/en\/trip\/lahore-to-murree/),
  "route page renders its heading": async () => assert.match(await (await fetch(`${BASE}/en/trip/lahore-to-murree`)).text(), /Lahore to Murree/),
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
