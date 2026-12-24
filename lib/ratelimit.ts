import { createHash } from "crypto";
import { rateLimited } from "./errors";
import { logger } from "./logger";
import { metrics } from "./metrics";

/**
 * In-memory token-bucket rate limiter (per server instance).
 *
 * Buckets refill continuously, so `limit` is both the burst size and the
 * sustained per-window rate. Limits are sized so legitimate eval traffic is
 * never throttled:
 *   - POST /api/eval/token : 60/min/IP   (a 40-intent eval run uses 40)
 *   - POST /mcp            : 300/min/token
 *   - POST /api/auth/*     : 30/min/IP   (credential-stuffing brake)
 *   - POST /api/chat       : 120/min/token
 * Every response carries X-RateLimit-Limit / -Remaining / -Reset; a rejection
 * is HTTP 429 with Retry-After. Override with RATE_LIMIT_<BUCKET>_PER_MINUTE,
 * or disable entirely with RATE_LIMIT_DISABLED=1 (local load tests only).
 *
 * Serverless note: buckets are per instance, so the effective fleet limit is
 * limit x instances. That is fine as abuse protection; for a hard global cap
 * move buckets to Redis/Upstash behind this same interface.
 */
interface Bucket {
  tokens: number;
  updated_at: number;
}

const g = globalThis as unknown as { __twiggyRateBuckets?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = (g.__twiggyRateBuckets ||= new Map());

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  reset_seconds: number;
  retry_after_seconds: number;
  headers: Record<string, string>;
}

export function checkRateLimit(key: string, limitPerMinute: number, now = Date.now()): RateLimitResult {
  const refillPerMs = limitPerMinute / 60_000;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: limitPerMinute, updated_at: now };
    buckets.set(key, bucket);
    // Opportunistic prune so a flood of distinct keys cannot grow unbounded.
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (now - b.updated_at > 10 * 60_000) buckets.delete(k);
    }
  }
  bucket.tokens = Math.min(limitPerMinute, bucket.tokens + (now - bucket.updated_at) * refillPerMs);
  bucket.updated_at = now;

  const allowed = bucket.tokens >= 1;
  if (allowed) bucket.tokens -= 1;
  const remaining = Math.max(0, Math.floor(bucket.tokens));
  const secondsToFull = Math.ceil((limitPerMinute - bucket.tokens) / (limitPerMinute / 60));
  const retryAfter = allowed ? 0 : Math.max(1, Math.ceil((1 - bucket.tokens) / (limitPerMinute / 60)));
  return {
    allowed,
    limit: limitPerMinute,
    remaining,
    reset_seconds: secondsToFull,
    retry_after_seconds: retryAfter,
    headers: {
      "X-RateLimit-Limit": String(limitPerMinute),
      "X-RateLimit-Remaining": String(remaining),
      "X-RateLimit-Reset": String(Math.floor(now / 1000) + secondsToFull),
    },
  };
}

export const RATE_LIMITS = {
  evalTokenPerMinute: 60,
  mcpPerMinute: 300,
  authPerMinute: 30,
  chatPerMinute: 120,
} as const;

function configuredLimit(bucketName: string, fallback: number): number {
  const raw = process.env[`RATE_LIMIT_${bucketName}_PER_MINUTE`];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** First hop of X-Forwarded-For (set by Vercel/proxies), else X-Real-IP. */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Hash bearer tokens before using them as bucket keys / log fields. */
export function tokenKey(token: string | null | undefined): string {
  if (!token) return "anonymous";
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

/**
 * Enforce a limit or throw a 429 ApiError. Returns headers to attach to the
 * success response so clients can see their remaining budget.
 */
export function enforceRateLimit(
  bucketName: string,
  key: string,
  limitPerMinute: number,
  requestId?: string,
): Record<string, string> {
  if (process.env.RATE_LIMIT_DISABLED === "1") return {};
  const limit = configuredLimit(bucketName, limitPerMinute);
  const result = checkRateLimit(`${bucketName}:${key}`, limit);
  if (!result.allowed) {
    metrics.rateLimitRejection();
    logger.warn("rate_limit_rejected", { request_id: requestId, bucket: bucketName, limit });
    throw rateLimited(result.retry_after_seconds, result.headers);
  }
  return result.headers;
}
