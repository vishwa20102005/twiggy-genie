import { searchRestaurants } from "@/lib/commerce";
import { beginRequest, errorResponse, json, queryParams, requireUser, validate } from "@/lib/http";
import { restaurantsQuerySchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = beginRequest(req);
  try {
    const u = requireUser(req);
    const q = validate(restaurantsQuerySchema, queryParams(req));
    return json(searchRestaurants(u, q), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
