import { NextResponse } from "next/server";
import { bearer, userFromToken, type AuthUser } from "./store";
import { ApiError, asApiError, GUARDRAIL_CODES, unauthorized } from "./errors";
import { latencyMs, logger, type RequestContext } from "./logger";
import { metrics } from "./metrics";

export { beginRequest, type RequestContext } from "./logger";
export { validate } from "./schemas";

/**
 * Shared HTTP plumbing for REST routes:
 *  - success: the payload as-is (contract unchanged) + X-Request-Id
 *  - failure: { error: { code, message, request_id, details? } }
 *  - every response is logged as one structured JSON line and counted.
 */
export function json(
  data: unknown,
  status = 200,
  ctx?: RequestContext,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  if (ctx) {
    metrics.httpRequest(status, latencyMs(ctx));
    logger.info("http_request", {
      request_id: ctx.request_id,
      method: ctx.method,
      path: ctx.path,
      status,
      latency_ms: latencyMs(ctx),
    });
  }
  return NextResponse.json(data, {
    status,
    headers: { ...(ctx ? { "X-Request-Id": ctx.request_id } : {}), ...extraHeaders },
  });
}

export function errorResponse(
  e: unknown,
  ctx?: RequestContext,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  const err = asApiError(e);
  if (GUARDRAIL_CODES.has(err.code)) metrics.guardrailBlock(err.code);
  if (ctx) {
    metrics.httpRequest(err.status, latencyMs(ctx));
    logger.warn("http_error", {
      request_id: ctx.request_id,
      method: ctx.method,
      path: ctx.path,
      status: err.status,
      code: err.code,
      message: err.message,
      latency_ms: latencyMs(ctx),
    });
  }
  return NextResponse.json(
    { error: { ...err.toJSON(), request_id: ctx?.request_id ?? null } },
    {
      status: err.status,
      headers: {
        ...(ctx ? { "X-Request-Id": ctx.request_id } : {}),
        ...(err.headers || {}),
        ...extraHeaders,
      },
    },
  );
}

export function requireUser(req: Request): AuthUser {
  const user = userFromToken(bearer(req));
  if (!user) {
    throw unauthorized("Missing or invalid bearer token. Get one via POST /api/eval/token or sign up / log in.");
  }
  return user;
}

/** Parse a JSON body. Empty body = {} (eval-token contract); malformed = 400. */
export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("BAD_JSON", "Request body is not valid JSON.");
  }
}

export function queryParams(req: Request): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams);
}

/**
 * CORS for the MCP endpoint: browser-based MCP clients and agent playgrounds
 * call /mcp cross-origin with a bearer token (no cookies), so a permissive
 * origin is safe here. Rate-limit and request-id headers are exposed so
 * clients can read their budget and quote request ids in bug reports.
 */
export function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version, X-Request-Id",
    "Access-Control-Expose-Headers":
      "X-Request-Id, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After",
    "Access-Control-Max-Age": "86400",
  };
}
