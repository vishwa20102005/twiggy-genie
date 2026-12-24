
import { evalToken } from "@/lib/auth";
import { json, body, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
/** REQUIRED CONTRACT: POST {"diet","allergens","city","budget"} -> {"token"} */
export async function POST(req: Request) {
  try { const input = await body(req); const { token, user_id, profile } = evalToken(input);
    return json({ token, user_id, profile, mcp_endpoint: "/mcp", usage: "Authorization: Bearer <token> on POST /mcp" });
  } catch (e) { return errorResponse(e); }
}
export async function GET() { return json({ usage: 'POST /api/eval/token {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500} -> {"token":"..."}' }); }
