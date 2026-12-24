import { getMenu } from "@/lib/commerce";
import { beginRequest, errorResponse, json, queryParams, requireUser, validate } from "@/lib/http";
import { menuQuerySchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const ctx = beginRequest(req);
  try {
    const u = requireUser(req);
    const { id } = await ctxParams.params;
    const q = validate(menuQuerySchema, queryParams(req));
    return json(getMenu(u, { restaurant_id: id, ...q }), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
