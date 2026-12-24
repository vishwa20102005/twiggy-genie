
import { json, requireUser, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function GET(req: Request) { try { const u = requireUser(req); return json({ user_id: u.user_id, profile: u.profile }); } catch (e) { return errorResponse(e); } }
