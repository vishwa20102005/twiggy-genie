import { beginRequest, errorResponse, json, requireUser } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = beginRequest(req);
  try {
    const u = requireUser(req);
    return json({ user_id: u.user_id, profile: u.profile }, 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}
