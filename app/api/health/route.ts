import { beginRequest, json } from "@/lib/http";
import { repo } from "@/lib/repo";
import { metrics } from "@/lib/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness probe: process up + catalog loaded. No auth, never cached. */
export async function GET(req: Request) {
  const ctx = beginRequest(req);
  const catalog = repo.catalog.counts();
  const snapshot = metrics.snapshot();
  return json(
    {
      status: "ok",
      service: "twiggy-genie",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
      uptime_seconds: snapshot.uptime_seconds,
      checks: {
        catalog: { status: catalog.restaurants > 0 && catalog.dishes > 0 ? "ok" : "empty", ...catalog },
        store: { status: "ok", backend: process.env.REPO_BACKEND || "memory" },
        mcp: { status: "ok", endpoint: "/mcp", tools: 8 },
      },
    },
    200,
    ctx,
    { "Cache-Control": "no-store" },
  );
}
