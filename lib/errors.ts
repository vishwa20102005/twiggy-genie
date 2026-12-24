/**
 * Typed application errors + the single error-code -> HTTP status mapping.
 *
 * Every REST error leaves the API in one envelope:
 *   { "error": { "code": string, "message": string, "request_id": string, "details"?: unknown } }
 * MCP tool errors keep the same { code, message } pair inside the JSON-RPC
 * result (isError: true), so existing MCP clients see no contract change.
 *
 * Status mapping deliberately preserves the pre-existing contract for legacy
 * codes (guardrail / confirmation / closed etc. were HTTP 400 on REST) and
 * only assigns new codes (validation, rate limit, internal) their proper
 * statuses. Do not "fix" legacy statuses without a contract version bump.
 */
export const ERROR_STATUS: Record<string, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  BAD_JSON: 400,
  BAD_ACTION: 400,
  UNKNOWN_TOOL: 400,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  // Legacy domain codes — historically HTTP 400 on REST, kept for compat.
  GUARDRAIL: 400,
  CLOSED: 400,
  CART_CONFLICT: 400,
  EMPTY_CART: 400,
  CONFIRMATION_REQUIRED: 400,
  INVALID_CONFIRMATION: 400,
  CONFIRMATION_EXPIRED: 400,
  HIGH_VALUE_CONFIRMATION_REQUIRED: 400,
  CANNOT_CANCEL: 400,
};

export function statusForCode(code: string): number {
  return ERROR_STATUS[code] ?? 400;
}

/** Codes that mean "a code guardrail refused this" — counted in /api/metrics. */
export const GUARDRAIL_CODES = new Set([
  "GUARDRAIL",
  "CONFIRMATION_REQUIRED",
  "INVALID_CONFIRMATION",
  "CONFIRMATION_EXPIRED",
  "HIGH_VALUE_CONFIRMATION_REQUIRED",
]);

export interface ApiErrorOptions {
  status?: number;
  details?: unknown;
  headers?: Record<string, string>;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(code: string, message: string, options: ApiErrorOptions = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = options.status ?? statusForCode(code);
    this.details = options.details;
    this.headers = options.headers;
  }

  /** Wire shape (request_id is added by the HTTP layer, which owns it). */
  toJSON(): { code: string; message: string; details?: unknown } {
    return {
      code: this.code,
      message: this.message,
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new ApiError("VALIDATION_ERROR", message, { details });
export const unauthorized = (message = "Missing or invalid bearer token.") => new ApiError("UNAUTHORIZED", message);
export const forbidden = (message: string) => new ApiError("FORBIDDEN", message);
export const notFound = (message: string) => new ApiError("NOT_FOUND", message);
export const rateLimited = (retryAfterSeconds: number, headers: Record<string, string>) =>
  new ApiError("RATE_LIMITED", `Rate limit exceeded. Retry after ${retryAfterSeconds}s.`, {
    headers: { ...headers, "Retry-After": String(retryAfterSeconds) },
    details: { retry_after_seconds: retryAfterSeconds },
  });

/** Normalise anything thrown into an ApiError without leaking internals. */
export function asApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const code = (e as { code?: unknown })?.code;
  const message = e instanceof Error ? e.message : String(e);
  if (typeof code === "string" && code) return new ApiError(code, message);
  // Plain Errors from legacy auth paths are client errors with safe messages.
  if (e instanceof Error) return new ApiError("VALIDATION_ERROR", message);
  return new ApiError("INTERNAL", "Internal server error.");
}
