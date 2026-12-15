import "server-only";
import { db } from "./db";

// Sliding-window rate limit stored in D1 (table rate_hits), so it holds across every Worker
// isolate and location instead of living in one process's memory.
const MAX_WINDOW_MS = 60 * 60_000; // rows older than this are never needed

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfter: number }> {
  const now = Date.now();
  const conn = db();
  const steps: D1PreparedStatement[] = [
    // 1. drop this key's hits that have left the window
    conn.prepare("DELETE FROM rate_hits WHERE key = ?1 AND at <= ?2").bind(key, now - windowMs),
    // 2. record this hit only if the key is still under its limit
    conn
      .prepare("INSERT INTO rate_hits (key, at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM rate_hits WHERE key = ?1) < ?3")
      .bind(key, now, limit),
    // 3. oldest hit still in the window, for Retry-After
    conn.prepare("SELECT MIN(at) AS first FROM rate_hits WHERE key = ?1").bind(key),
  ];
  // Now and then, clear out stale rows for every key.
  if (Math.random() < 0.02) steps.push(conn.prepare("DELETE FROM rate_hits WHERE at <= ?1").bind(now - MAX_WINDOW_MS));
  const [, inserted, oldest] = await conn.batch(steps);
  if (inserted.meta.changes === 1) return { ok: true, retryAfter: 0 };
  const first = (oldest.results[0] as { first: number | null } | undefined)?.first ?? now;
  return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - first)) / 1000)) };
}

export function clientIp(req: Request): string {
  // Cloudflare sets cf-connecting-ip to the real visitor address.
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}
