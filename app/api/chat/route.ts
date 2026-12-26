import { runAgent, type AgentEvent } from "@/lib/agent";
import { beginRequest, body, errorResponse, requireUser, validate } from "@/lib/http";
import { chatSchema } from "@/lib/schemas";
import { bearer } from "@/lib/store";
import { enforceRateLimit, RATE_LIMITS, tokenKey } from "@/lib/ratelimit";
import { latencyMs, logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Streaming Genie chat (SSE): tool-call trace + text + cart events. */
export async function POST(req: Request) {
  const ctx = beginRequest(req);
  let rateHeaders: Record<string, string>;
  let input: { message: string; history?: unknown[]; lang?: "en" | "hi" | "ta" | "te" | "kn"; cart_id?: string };
  let user;
  try {
    user = requireUser(req);
    rateHeaders = enforceRateLimit("CHAT", tokenKey(bearer(req)), RATE_LIMITS.chatPerMinute, ctx.request_id);
    input = validate(chatSchema, await body(req));
  } catch (e) {
    return errorResponse(e, ctx);
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent | { type: string }) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        await runAgent(
          user,
          input.message,
          (input.history as unknown[]) || [],
          send,
          input.lang || "en",
          input.cart_id,
        );
      } catch (e) {
        send({ type: "text", text: "⚠️ " + (e instanceof Error ? e.message : String(e)) });
      }
      send({ type: "done" });
      controller.close();
      metrics.httpRequest(200, latencyMs(ctx));
      logger.info("http_request", {
        request_id: ctx.request_id,
        method: ctx.method,
        path: ctx.path,
        status: 200,
        latency_ms: latencyMs(ctx),
        stream: "sse",
      });
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Request-Id": ctx.request_id,
      ...rateHeaders,
    },
  });
}
