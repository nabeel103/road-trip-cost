// Shared key-value store for the route cache and rate limits.
// Upstash Redis over its REST API when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set, so every server
// instance (Vercel runs many) shares them. Otherwise this instance's memory: fine for one server or development.
// Fails open: if the store is down, the cache misses and requests are not limited, rather than the app breaking.

type Cmd = (string | number)[];
const mem = new Map<string, { v: string; exp: number }>();
const MAX_MEM_KEYS = 10_000;

const upstash = () => {
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
};

async function redis(cmds: Cmd[]): Promise<unknown[]> {
  const u = upstash()!;
  const res = await fetch(`${u.url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${u.token}` },
    body: JSON.stringify(cmds),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  return ((await res.json()) as { result: unknown }[]).map((r) => r.result);
}

function memGet(key: string): string | null {
  const e = mem.get(key);
  if (!e) return null;
  if (e.exp < Date.now()) { mem.delete(key); return null; }
  return e.v;
}
function memSet(key: string, v: string, ttlSec: number) {
  if (mem.size >= MAX_MEM_KEYS) mem.delete(mem.keys().next().value!); // oldest first
  mem.set(key, { v, exp: Date.now() + ttlSec * 1000 });
}

export async function getJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = upstash() ? ((await redis([["GET", key]]))[0] as string | null) : memGet(key);
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch (e) {
    console.error("store get failed", e);
    return null;
  }
}

export async function setJSON(key: string, value: unknown, ttlSec: number): Promise<void> {
  const raw = JSON.stringify(value);
  try {
    if (upstash()) await redis([["SET", key, raw, "EX", ttlSec]]);
    else memSet(key, raw, ttlSec);
  } catch (e) {
    console.error("store set failed", e);
  }
}

// Adds one to a counter that expires ttlSec after it was created; returns the new count (0 if the store is down).
export async function incr(key: string, ttlSec: number): Promise<number> {
  try {
    if (upstash()) return Number((await redis([["INCR", key], ["EXPIRE", key, ttlSec, "NX"]]))[0]);
    const n = Number(memGet(key) ?? 0) + 1;
    const e = mem.get(key);
    if (e) e.v = String(n); else memSet(key, String(n), ttlSec);
    return n;
  } catch (e) {
    console.error("store incr failed", e);
    return 0;
  }
}
