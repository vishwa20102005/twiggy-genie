
import { runAgent } from "@/lib/agent";
import { requireUser, body, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Streaming Genie chat (SSE): tool-call trace + text + cart events. */
export async function POST(req: Request) {
  let user; try { user = requireUser(req); } catch (e) { return errorResponse(e); }
  const b = await body(req);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: any) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try { await runAgent(user, String(b.message || ""), b.history || [], send, b.lang || "en"); }
      catch (e: any) { send({ type: "text", text: "⚠️ " + (e?.message || String(e)) }); }
      send({ type: "done" }); controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" } });
}
