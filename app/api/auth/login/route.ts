
import { login } from "@/lib/auth"; import { json, body, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(req: Request) { try { return json(login(await body(req))); } catch (e) { return errorResponse(e); } }
