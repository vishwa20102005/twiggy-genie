import { randomUUID } from "crypto";

/**
 * Structured JSON logging: one JSON object per line on stdout/stderr, so any
 * log platform (Vercel, CloudWatch, Loki, `jq`) can parse it without regexes.
 * Every request gets a request_id that is echoed in the X-Request-Id response
 * header and in error envelopes, tying a client-visible failure to its logs.
 *
 * LOG_LEVEL=debug|info|warn|error|silent (default: info).
 * Secrets are redacted by key name before anything is written.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";
const ORDER: Record<LogLevel | "silent", number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

function threshold(): number {
  const raw = (process.env.LOG_LEVEL || "info").toLowerCase() as LogLevel | "silent";
  return ORDER[raw] ?? ORDER.info;
}

const SECRET_KEY = /token|password|secret|authorization|api[_-]?key|cookie/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
  }
  return out;
}

export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  if (ORDER[level] < threshold()) return;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    service: "twiggy-genie",
    ...(redact(fields) as Record<string, unknown>),
  });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (event: string, fields?: Record<string, unknown>) => log("debug", event, fields),
  info: (event: string, fields?: Record<string, unknown>) => log("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => log("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => log("error", event, fields),
};

/** Honour a sane inbound X-Request-Id (for tracing across services), else mint one. */
export function requestIdFrom(req: Request): string {
  const inbound = req.headers.get("x-request-id")?.trim();
  if (inbound && /^[A-Za-z0-9._-]{8,128}$/.test(inbound)) return inbound;
  return randomUUID();
}

export interface RequestContext {
  request_id: string;
  method: string;
  path: string;
  started_at: number;
}

export function beginRequest(req: Request): RequestContext {
  let path = req.url;
  try {
    path = new URL(req.url).pathname;
  } catch {
    /* keep raw url */
  }
  return { request_id: requestIdFrom(req), method: req.method, path, started_at: Date.now() };
}

export function latencyMs(ctx: RequestContext): number {
  return Math.max(0, Date.now() - ctx.started_at);
}
