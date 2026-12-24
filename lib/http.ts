
import { NextResponse } from "next/server";
import { bearer, userFromToken } from "./store";
import { ToolError } from "./commerce";
export const json = (data: any, status = 200) => NextResponse.json(data, { status });
export function requireUser(req: Request) {
  const user = userFromToken(bearer(req));
  if (!user) throw new ToolError("UNAUTHORIZED", "Missing or invalid bearer token. Get one via POST /api/eval/token or sign up / log in.");
  return user;
}
export function errorResponse(e: any) {
  const status = e?.code === "UNAUTHORIZED" ? 401 : e?.code === "NOT_FOUND" ? 404 : e?.code === "FORBIDDEN" ? 403 : 400;
  return json({ error: { code: e?.code || "ERROR", message: e?.message || String(e) } }, status);
}
export async function body(req: Request) { try { return await req.json(); } catch { return {}; } }
