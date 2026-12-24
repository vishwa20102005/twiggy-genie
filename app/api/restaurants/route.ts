
import { searchRestaurants } from "@/lib/commerce"; import { json, requireUser, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function GET(req: Request) {
  try { const u = requireUser(req); const q = Object.fromEntries(new URL(req.url).searchParams);
    return json(searchRestaurants(u, { ...q, max_price: q.max_price ? Number(q.max_price) : undefined, limit: q.limit ? Number(q.limit) : undefined }));
  } catch (e) { return errorResponse(e); }
}
