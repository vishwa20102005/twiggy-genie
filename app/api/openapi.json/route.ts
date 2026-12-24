import { beginRequest, json } from "@/lib/http";
import { openApiSpec } from "@/lib/openapi";

export const runtime = "nodejs";

/** OpenAPI 3.1 spec of the REST API + MCP tools (x-mcp-tools). Cacheable. */
export async function GET(req: Request) {
  const ctx = beginRequest(req);
  return json(openApiSpec(), 200, ctx, {
    "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
  });
}
