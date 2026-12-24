import { beginRequest, errorResponse, json } from "@/lib/http";
import { metrics } from "@/lib/metrics";
import { ApiError } from "@/lib/errors";
import { bearer } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Real per-instance counters (tool calls, guardrail blocks, orders, latency).
 * Open by default for demo/eval visibility; set METRICS_TOKEN to require
 * `Authorization: Bearer <METRICS_TOKEN>` in a real deployment.
 */
export async function GET(req: Request) {
  const ctx = beginRequest(req);
  try {
    const required = process.env.METRICS_TOKEN;
    if (required && bearer(req) !== required) {
      throw new ApiError("UNAUTHORIZED", "Metrics require the METRICS_TOKEN bearer token.");
    }
    return json(metrics.snapshot(), 200, ctx, { "Cache-Control": "no-store" });
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
