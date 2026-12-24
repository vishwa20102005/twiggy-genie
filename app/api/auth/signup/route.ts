
import { signup } from "@/lib/auth"; import { json, body, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(req: Request) { try { return json(signup(await body(req)), 201); } catch (e) { return errorResponse(e); } }
