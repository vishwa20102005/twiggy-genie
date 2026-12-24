/**
 * Real in-process metrics, exposed at GET /api/metrics.
 *
 * Counters live on globalThis so they survive Next.js module reloads in dev
 * and are shared across route bundles in one server instance. On serverless
 * each instance reports its own counters (documented in the payload) — for
 * fleet-wide numbers, ship the structured logs to a metrics backend instead.
 * No user data is recorded: only counts, tool names, codes and latencies.
 */
interface LatencyStat {
  count: number;
  total_ms: number;
  max_ms: number;
}

interface MetricsState {
  started_at: number;
  http_requests: number;
  http_by_status_class: Record<string, number>;
  tool_calls: Record<string, number>;
  tool_errors: Record<string, number>;
  guardrail_blocks: number;
  guardrail_blocks_by_code: Record<string, number>;
  orders_placed: number;
  orders_cancelled: number;
  rate_limit_rejections: number;
  validation_errors: number;
  tool_latency: Record<string, LatencyStat>;
  http_latency: LatencyStat;
}

const g = globalThis as unknown as { __twiggyMetrics?: MetricsState };
if (!g.__twiggyMetrics) {
  g.__twiggyMetrics = {
    started_at: Date.now(),
    http_requests: 0,
    http_by_status_class: {},
    tool_calls: {},
    tool_errors: {},
    guardrail_blocks: 0,
    guardrail_blocks_by_code: {},
    orders_placed: 0,
    orders_cancelled: 0,
    rate_limit_rejections: 0,
    validation_errors: 0,
    tool_latency: {},
    http_latency: { count: 0, total_ms: 0, max_ms: 0 },
  };
}
const m: MetricsState = g.__twiggyMetrics;

const bump = (rec: Record<string, number>, key: string) => {
  rec[key] = (rec[key] || 0) + 1;
};
function observe(stat: LatencyStat, ms: number) {
  stat.count += 1;
  stat.total_ms += ms;
  stat.max_ms = Math.max(stat.max_ms, ms);
}
const avg = (s: LatencyStat) => (s.count ? Math.round((s.total_ms / s.count) * 100) / 100 : 0);

export const metrics = {
  httpRequest(status: number, latencyMs: number) {
    m.http_requests += 1;
    bump(m.http_by_status_class, `${Math.floor(status / 100)}xx`);
    observe(m.http_latency, latencyMs);
  },
  toolCall(name: string, latencyMs: number, errorCode?: string) {
    bump(m.tool_calls, name);
    if (errorCode) bump(m.tool_errors, name);
    const stat = (m.tool_latency[name] ||= { count: 0, total_ms: 0, max_ms: 0 });
    observe(stat, latencyMs);
  },
  guardrailBlock(code: string) {
    m.guardrail_blocks += 1;
    bump(m.guardrail_blocks_by_code, code);
  },
  orderPlaced() {
    m.orders_placed += 1;
  },
  orderCancelled() {
    m.orders_cancelled += 1;
  },
  rateLimitRejection() {
    m.rate_limit_rejections += 1;
  },
  validationError() {
    m.validation_errors += 1;
  },
  snapshot() {
    const toolLatency: Record<string, { count: number; avg_ms: number; max_ms: number }> = {};
    let toolCount = 0;
    let toolTotalMs = 0;
    for (const [name, s] of Object.entries(m.tool_latency)) {
      toolLatency[name] = { count: s.count, avg_ms: avg(s), max_ms: s.max_ms };
      toolCount += s.count;
      toolTotalMs += s.total_ms;
    }
    return {
      service: "twiggy-genie",
      scope: "per-instance in-memory counters (reset on cold start / redeploy)",
      started_at: new Date(m.started_at).toISOString(),
      uptime_seconds: Math.round((Date.now() - m.started_at) / 1000),
      http: {
        requests: m.http_requests,
        by_status_class: { ...m.http_by_status_class },
        latency_avg_ms: avg(m.http_latency),
        latency_max_ms: m.http_latency.max_ms,
      },
      tools: {
        calls_total: Object.values(m.tool_calls).reduce((a, b) => a + b, 0),
        calls_by_tool: { ...m.tool_calls },
        errors_by_tool: { ...m.tool_errors },
        latency_avg_ms: toolCount ? Math.round((toolTotalMs / toolCount) * 100) / 100 : 0,
        latency_by_tool: toolLatency,
      },
      guardrails: { blocks_total: m.guardrail_blocks, blocks_by_code: { ...m.guardrail_blocks_by_code } },
      orders: { placed: m.orders_placed, cancelled: m.orders_cancelled },
      rate_limit_rejections: m.rate_limit_rejections,
      validation_errors: m.validation_errors,
    };
  },
};
