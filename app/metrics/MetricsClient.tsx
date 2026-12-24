"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type EvalSummary = {
  intents: number;
  task_success: number;
  success_rate: number;
  constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  cost_inr: number;
  ran_at?: string;
} | null;

const fmtUptime = (s: number) =>
  s < 60
    ? `${s}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m ${s % 60}s`
      : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

export default function MetricsClient({ evalSummary }: { evalSummary: EvalSummary }) {
  const [data, setData] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [auto, setAuto] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const [mRes, hRes] = await Promise.all([fetch("/api/metrics"), fetch("/api/health")]);
      const m = await mRes.json();
      if (!mRes.ok) throw new Error(m?.error?.message || `Metrics failed (${mRes.status})`);
      setData(m);
      if (hRes.ok) setHealth(await hRes.json());
      setError("");
      setUpdatedAt(new Date());
    } catch (e: any) {
      setError(e.message || "Could not load metrics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const kickoff = setTimeout(load, 0);
    if (auto) {
      timer.current = setInterval(() => {
        if (!document.hidden) load();
      }, 5000);
    }
    return () => {
      clearTimeout(kickoff);
      if (timer.current) clearInterval(timer.current);
    };
  }, [auto, load]);

  const toolRows: [string, number][] = data ? Object.entries(data.tools.calls_by_tool) : [];
  toolRows.sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="row-between" style={{ flexWrap: "wrap", marginBottom: 16 }}>
        <p className="muted" style={{ margin: 0 }} aria-live="polite">
          {health ? (
            <>
              <span className="badge badge-safe">● {health.status}</span> {health.service} v{health.version} · catalog{" "}
              {health.checks?.catalog?.restaurants} restaurants / {health.checks?.catalog?.dishes} dishes · MCP{" "}
              {health.checks?.mcp?.tools} tools
            </>
          ) : (
            "Checking health…"
          )}
          {updatedAt && <> · updated {updatedAt.toLocaleTimeString()}</>}
        </p>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <label className="small">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-refresh (5s)
          </label>
          <button type="button" className="btn btn-small" onClick={load}>
            ↻ Refresh now
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="metric-grid" aria-busy="true" aria-label="Loading metrics">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card skeleton-card" aria-hidden="true">
              <div className="skeleton" style={{ width: "60%" }} />
              <div className="skeleton" style={{ width: "40%", height: 36 }} />
            </div>
          ))}
        </div>
      ) : error && !data ? (
        <div className="card state-box error-box" role="alert">
          <span className="big" aria-hidden="true">
            ⚠️
          </span>
          <p>{error}</p>
          <button type="button" className="btn" onClick={load}>
            Retry
          </button>
        </div>
      ) : data ? (
        <>
          {error && (
            <p className="card error-box" role="alert">
              ⚠️ Last refresh failed: {error} (showing previous numbers)
            </p>
          )}
          <section aria-label="Key metrics">
            <div className="metric-grid">
              <Metric label="Tool calls" value={data.tools.calls_total} sub={`avg ${data.tools.latency_avg_ms} ms`} />
              <Metric
                label="🛡️ Guardrail blocks"
                value={data.guardrails.blocks_total}
                sub={
                  Object.entries(data.guardrails.blocks_by_code)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ") || "none yet"
                }
              />
              <Metric label="Orders placed" value={data.orders.placed} sub={`${data.orders.cancelled} cancelled`} />
              <Metric
                label="HTTP requests"
                value={data.http.requests}
                sub={Object.entries(data.http.by_status_class)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" · ")}
              />
              <Metric
                label="HTTP latency avg"
                value={`${data.http.latency_avg_ms} ms`}
                sub={`max ${data.http.latency_max_ms} ms`}
              />
              <Metric
                label="Uptime"
                value={fmtUptime(data.uptime_seconds)}
                sub={`since ${new Date(data.started_at).toLocaleString()}`}
              />
              <Metric
                label="Validation errors"
                value={data.validation_errors}
                sub={`${data.rate_limit_rejections} rate-limit rejections`}
              />
              <Metric
                label="Tool errors"
                value={Object.values(data.tools.errors_by_tool as Record<string, number>).reduce((a, b) => a + b, 0)}
                sub="across all tools"
              />
            </div>
          </section>

          <section className="card" aria-labelledby="tool-table-heading">
            <h2 id="tool-table-heading" style={{ fontSize: 18 }}>
              Tool calls &amp; latency
            </h2>
            {toolRows.length > 0 && (
              <svg viewBox="0 0 640 190" role="img" aria-label="Tool calls bar chart" style={{ width: "100%", marginBottom: 12 }}>
                {toolRows.map(([name, n], i) => {
                  const max = Math.max(...toolRows.map(([, v]) => v), 1);
                  const w = (n / max) * 380;
                  return (
                    <g key={name}>
                      <text x="0" y={24 + i * 21} fill="currentColor" fontSize="12.5">{name}</text>
                      <rect x="170" y={13 + i * 21} width={w} height="14" rx="7" fill="#f59e0b" />
                      <text x={178 + w} y={24 + i * 21} fill="currentColor" fontSize="12.5" fontWeight="700">{n}</text>
                    </g>
                  );
                })}
              </svg>
            )}
            {toolRows.length === 0 ? (
              <p className="muted">
                No tool calls yet on this instance — order something in Chat or Browse, then watch this move.
              </p>
            ) : (
              <div className="table-scroll">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">Tool</th>
                      <th scope="col">Calls</th>
                      <th scope="col">Errors</th>
                      <th scope="col">Avg latency</th>
                      <th scope="col">Max latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {toolRows.map(([name, calls]) => (
                      <tr key={name}>
                        <td>
                          <code>{name}</code>
                        </td>
                        <td>{calls}</td>
                        <td>{data.tools.errors_by_tool[name] || 0}</td>
                        <td>{data.tools.latency_by_tool[name]?.avg_ms ?? 0} ms</td>
                        <td>{data.tools.latency_by_tool[name]?.max_ms ?? 0} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="small muted">{data.scope}. Counters are real, recorded in-process by the tool/HTTP layer.</p>
          </section>
        </>
      ) : null}

      <section className="card" aria-labelledby="eval-heading">
        <h2 id="eval-heading" style={{ fontSize: 18 }}>
          Eval results (scripts/eval.mjs)
        </h2>
        {evalSummary ? (
          <>
            <div className="metric-grid">
              <Metric
                label="Task success"
                value={`${evalSummary.task_success}/${evalSummary.intents}`}
                sub={`${Math.round(evalSummary.success_rate * 1000) / 10}% of intents`}
              />
              <Metric
                label="Constraint violations"
                value={evalSummary.constraint_violations}
                sub="allergen/diet breaches"
              />
              <Metric label="Avg tool calls" value={evalSummary.avg_tool_calls} sub="per intent" />
              <Metric
                label="Avg latency"
                value={`${evalSummary.avg_latency_ms} ms`}
                sub={`cost ₹${evalSummary.cost_inr} per run`}
              />
            </div>
            {evalSummary.ran_at && (
              <p className="small muted">
                Last full run: {new Date(evalSummary.ran_at).toLocaleString()} (eval-results.json)
              </p>
            )}
          </>
        ) : (
          <p className="muted">
            No eval-results.json found. Run <code>npm run eval</code> against a running server.
          </p>
        )}
      </section>
    </>
  );
}

function Metric({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="card metric-card">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}
