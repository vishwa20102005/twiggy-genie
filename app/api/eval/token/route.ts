import { evalToken } from "@/lib/auth";
import { beginRequest, body, errorResponse, json, validate } from "@/lib/http";
import { evalTokenSchema } from "@/lib/schemas";
import { clientIp, enforceRateLimit, RATE_LIMITS } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** REQUIRED CONTRACT: POST {"diet","allergens","city","budget"} -> {"token"} */
export async function POST(req: Request) {
  const ctx = beginRequest(req);
  try {
    const rateHeaders = enforceRateLimit("EVAL_TOKEN", clientIp(req), RATE_LIMITS.evalTokenPerMinute, ctx.request_id);
    const input = validate(evalTokenSchema, await body(req));
    const { token, user_id, profile } = evalToken(input);
    return json(
      { token, user_id, profile, mcp_endpoint: "/mcp", usage: "Authorization: Bearer <token> on POST /mcp" },
      200,
      ctx,
      rateHeaders,
    );
  } catch (e) {
    return errorResponse(e, ctx);
  }
}

export async function GET(req: Request) {
  const ctx = beginRequest(req);
  return json(
    {
      usage:
        'POST /api/eval/token {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500} -> {"token":"..."}',
    },
    200,
    ctx,
  );
}
