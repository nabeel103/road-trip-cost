// Fixed-window rate limit per client IP.
// ponytail: per-instance memory; use a shared store (Upstash, Supabase) once there are several instances.
export function rateLimiter(limit: number, windowMs = 60_000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (request: Request): boolean => {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (h.reset < now) hits.delete(k); // keep memory bounded
    const h = hits.get(ip);
    if (!h || h.reset < now) { hits.set(ip, { n: 1, reset: now + windowMs }); return false; }
    return ++h.n > limit;
  };
}
