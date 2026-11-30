/**
 * Rate limiting for auth and other sensitive routes.
 *
 * Shared store: Upstash Redis (REST API, no SDK). Vercel runs many short-lived server
 * instances, so counts must live outside the process to mean anything. Configure with
 * the env vars the Vercel Upstash integration adds:
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN   (or KV_REST_API_URL + KV_REST_API_TOKEN)
 *
 * Fallback: if Upstash isn't configured or is unreachable, an in-memory counter is used
 * (per instance, best effort) so sign-in never goes down because the counter did.
 *
 * Two shapes:
 *  - rateLimit(key, limit, windowMs): every call counts (e.g. requests per IP).
 *  - failureLimit: only failures count (e.g. wrong passwords per account), so a user
 *    who signs in successfully is never slowed down.
 */

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
};

// ── Upstash REST ────────────────────────────────────────────────────────────

function upstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

let warnedFallback = false;
function warnFallback(reason: string) {
  if (warnedFallback) return;
  warnedFallback = true;
  console.warn(`rate-limit: using in-memory fallback (${reason})`);
}

type PipelineResult = Array<{ result?: unknown; error?: string }>;

async function upstashPipeline(commands: (string | number)[][]): Promise<PipelineResult | null> {
  const cfg = upstashConfig();
  if (!cfg) {
    warnFallback("Upstash not configured");
    return null;
  }
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) {
      warnFallback(`Upstash HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as PipelineResult;
  } catch (err) {
    warnFallback(err instanceof Error ? err.message : "Upstash unreachable");
    return null;
  }
}

// ── In-memory fallback ──────────────────────────────────────────────────────

const memory = new Map<string, { count: number; resetAt: number }>();

function memoryIncr(key: string, windowMs: number, now: number): { count: number; resetAt: number } {
  if (memory.size > 10_000) {
    for (const [k, b] of memory) if (b.resetAt <= now) memory.delete(k);
  }
  const b = memory.get(key);
  if (!b || b.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    memory.set(key, fresh);
    return fresh;
  }
  b.count += 1;
  return b;
}

function memoryPeek(key: string, now: number): { count: number; resetAt: number } {
  const b = memory.get(key);
  if (!b || b.resetAt <= now) return { count: 0, resetAt: now };
  return b;
}

// ── Fixed-window keys ───────────────────────────────────────────────────────

function windowKey(key: string, windowMs: number, now: number) {
  const bucket = Math.floor(now / windowMs);
  return { redisKey: `rl:${key}:${bucket}`, resetAt: (bucket + 1) * windowMs };
}

function normalizeKeyPart(s: string) {
  return s.trim().toLowerCase().slice(0, 200);
}

/** Count this call; blocked once more than `limit` calls happen in the window. */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const now = Date.now();
  const { redisKey, resetAt } = windowKey(normalizeKeyPart(key), windowMs, now);
  let count: number;
  let reset = resetAt;

  const res = await upstashPipeline([
    ["INCR", redisKey],
    ["PEXPIRE", redisKey, windowMs + 1000],
  ]);
  if (res && typeof res[0]?.result === "number") {
    count = res[0].result as number;
  } else {
    const m = memoryIncr(redisKey, windowMs, now);
    count = m.count;
    reset = m.resetAt;
  }

  const retryAfterSec = Math.max(1, Math.ceil((reset - now) / 1000));
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSec };
}

/** Failure-only limiter: check before the attempt, record only when it fails. */
export const failureLimit = {
  async isBlocked(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const { redisKey, resetAt } = windowKey(`fail:${normalizeKeyPart(key)}`, windowMs, now);
    let count = 0;
    let reset = resetAt;
    const res = await upstashPipeline([["GET", redisKey]]);
    if (res) {
      count = Number(res[0]?.result ?? 0) || 0;
    } else {
      const m = memoryPeek(redisKey, now);
      count = m.count;
      if (m.count) reset = m.resetAt;
    }
    const retryAfterSec = Math.max(1, Math.ceil((reset - now) / 1000));
    return { ok: count < limit, remaining: Math.max(0, limit - count), retryAfterSec };
  },

  async recordFailure(key: string, windowMs: number): Promise<void> {
    const now = Date.now();
    const { redisKey } = windowKey(`fail:${normalizeKeyPart(key)}`, windowMs, now);
    const res = await upstashPipeline([
      ["INCR", redisKey],
      ["PEXPIRE", redisKey, windowMs + 1000],
    ]);
    if (!res) memoryIncr(redisKey, windowMs, now);
  },
};

/** Standard 429 response body + Retry-After header. */
export function tooManyResponseInit(retryAfterSec: number) {
  return { status: 429, headers: { "Retry-After": String(retryAfterSec) } };
}

/**
 * Client IP. On Vercel, x-vercel-forwarded-for / x-real-ip are set by the platform and
 * can't be spoofed by the client; x-forwarded-for's first entry can be, so it's last.
 */
export function clientIpFromRequest(req: Request): string {
  const vercel = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel;
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xf = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xf) return xf;
  return "unknown";
}
