
import { previewOrder, placeOrder, trackOrder, cancelOrder } from "@/lib/commerce"; import { json, body, requireUser, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
/** POST {action:"preview"|"place"|"track"|"cancel", ...} */
export async function POST(req: Request) {
  try { const u = requireUser(req); const b = await body(req);
    const fn = { preview: previewOrder, place: placeOrder, track: trackOrder, cancel: cancelOrder }[b.action as string];
    if (!fn) return json({ error: { code: "BAD_ACTION", message: "action must be preview|place|track|cancel" } }, 400);
    return json(fn(u, b));
  } catch (e) { return errorResponse(e); }
}
export async function GET(req: Request) { try { return json(trackOrder(requireUser(req), Object.fromEntries(new URL(req.url).searchParams))); } catch (e) { return errorResponse(e); } }
