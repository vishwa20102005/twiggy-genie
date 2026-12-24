import { cancelOrder, placeOrder, previewOrder, trackOrder } from "@/lib/commerce";
import { beginRequest, body, errorResponse, json, queryParams, requireUser, validate } from "@/lib/http";
import { ordersBodySchema, ordersQuerySchema } from "@/lib/schemas";
import { ApiError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {action:"preview"|"place"|"track"|"cancel", ...} */
export async function POST(req: Request) {
  const ctx = beginRequest(req);
  try {
    const u = requireUser(req);
    const raw = await body(req);
    if (typeof raw.action !== "string" || !["preview", "place", "track", "cancel"].includes(raw.action)) {
      throw new ApiError("BAD_ACTION", "action must be preview|place|track|cancel");
    }
    const b = validate(ordersBodySchema, raw);
    const fn = { preview: previewOrder, place: placeOrder, track: trackOrder, cancel: cancelOrder }[b.action];
    return json(fn(u, b), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}

export async function GET(req: Request) {
  const ctx = beginRequest(req);
  try {
    const q = validate(ordersQuerySchema, queryParams(req));
    return json(trackOrder(requireUser(req), q), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
