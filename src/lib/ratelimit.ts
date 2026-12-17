// Fixed-window rate limit per client IP, counted in the shared store (src/lib/store.ts), so it holds across instances.
import { incr } from "./store.ts";

// The client's IP. On Vercel, x-real-ip and x-forwarded-for are set by the platform, not the client.
// Elsewhere, put the app behind a proxy that overwrites them, or a client could pick its own bucket.
const clientIp = (request: Request) =>
  request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

export function rateLimiter(name: string, limit: number, windowSec = 60) {
  return async (request: Request): Promise<boolean> => {
    const bucket = Math.floor(Date.now() / (windowSec * 1000));
    return (await incr(`rl:${name}:${clientIp(request)}:${bucket}`, windowSec)) > limit;
  };
}
