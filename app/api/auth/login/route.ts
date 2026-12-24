import { login } from "@/lib/auth";
import { beginRequest, body, errorResponse, json, validate } from "@/lib/http";
import { loginSchema } from "@/lib/schemas";
import { clientIp, enforceRateLimit, RATE_LIMITS } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ctx = beginRequest(req);
  try {
    const rateHeaders = enforceRateLimit("AUTH", clientIp(req), RATE_LIMITS.authPerMinute, ctx.request_id);
    const input = validate(loginSchema, await body(req));
    return json(login(input), 200, ctx, rateHeaders);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
