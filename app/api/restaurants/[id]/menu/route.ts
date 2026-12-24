
import { getMenu } from "@/lib/commerce"; import { json, requireUser, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function GET(req: Request, ctx: any) {
  try { const u = requireUser(req); const { id } = await ctx.params;
    const q = Object.fromEntries(new URL(req.url).searchParams);
    return json(getMenu(u, { restaurant_id: id, safe_only: q.safe_only === "true", query: q.query }));
  } catch (e) { return errorResponse(e); }
}
