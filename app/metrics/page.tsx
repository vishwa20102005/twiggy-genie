import { readFile } from "fs/promises";
import path from "path";
import Link from "next/link";
import MetricsClient, { type EvalSummary } from "./MetricsClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Metrics — Twiggy Genie",
  description: "Live tool calls, guardrail blocks, latency and orders from /api/metrics, plus eval results.",
};

/** Eval summary is read server-side from eval-results.json (written by scripts/eval.mjs). */
async function loadEvalSummary(): Promise<EvalSummary> {
  try {
    const raw = await readFile(path.join(process.cwd(), "eval-results.json"), "utf8");
    return JSON.parse(raw).summary ?? null;
  } catch {
    return null;
  }
}

export default async function MetricsPage() {
  const evalSummary = await loadEvalSummary();
  return (
    <>
      <header className="wrap site-header">
        <div>
          <h1 className="brand">
            📊 Twiggy <span className="accent">Metrics</span>
          </h1>
          <p className="tagline">Real per-instance counters from /api/metrics · auto-refreshes every 5s</p>
        </div>
        <nav className="header-actions" aria-label="Metrics">
          <Link className="btn btn-small" href="/" style={{ textDecoration: "none" }}>
            🧞 Back to Genie
          </Link>
          <a className="btn btn-small" href="/api/openapi.json" style={{ textDecoration: "none" }}>
            API docs (OpenAPI)
          </a>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="wrap" style={{ paddingBottom: 24 }}>
        <MetricsClient evalSummary={evalSummary} />
      </main>
      <footer className="wrap site-footer">
        <nav aria-label="Footer">
          <Link href="/">Chat &amp; Browse</Link>
          <a href="/api/openapi.json">API docs (OpenAPI)</a>
          <a href="/api/health">Health</a>
          <a href="/api/metrics">Raw /api/metrics JSON</a>
        </nav>
      </footer>
    </>
  );
}
