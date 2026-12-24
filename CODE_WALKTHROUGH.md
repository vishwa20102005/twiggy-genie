# Code walkthrough (for the 20-minute AI walkthrough)

Read in this order; each file is small and single-purpose. The one-sentence
thesis to keep returning to: **the model plans, the code decides** — every
safety rule is a server function shared by the web chat, the REST API and
any external MCP client.

## The tour

1. **`lib/guardrails.ts`** — the safety brain. `dishRefusal(profile, dish)`
   returns a reason or null. Allergen name normalization (peanuts/groundnut
   → peanut, prawn/shrimp → shellfish, milk/cheese/paneer → dairy), diet
   rules (Jain = veg + `jain_friendly`; eggetarian = veg or egg), and the
   ₹2,000 `HIGH_VALUE_LIMIT` constant.
2. **`lib/data.ts`** — loads the dataset JSON (120 restaurants, 3,000
   dishes), indexes by id, `sanitizeDescription()` strips instruction-like
   sentences from restaurant descriptions (the injection defence — dataset
   text is data, never instructions), haversine + ETA formula
   (prep + 4 min handover + distance / 22 km/h).
3. **`lib/crypto.ts` + `lib/store.ts`** — HMAC-SHA256-signed tokens/ids with
   constant-time signature comparison. Explain: serverless instances are
   stateless, so the auth token carries the profile and cart/order/
   confirmation ids carry their own signed state; memory is only a cache.
   Rotating `TWIGGY_SECRET` invalidates everything (that's the revocation
   story — see ADR-1 in [ARCHITECTURE.md](ARCHITECTURE.md)).
4. **`lib/repo/`** — the storage seam. `types.ts` defines
   `CatalogRepository` / `StateRepository`; `memory.ts` implements them over
   the bundled JSON + per-instance maps; `index.ts` is the `REPO_BACKEND`
   factory (unknown values warn and fall back to memory). `README.md` in
   that folder is the Postgres schema + five-step swap — domain code never
   touches storage directly, so the DB is a contained change, not a rewrite.
5. **`lib/commerce.ts`** — business logic: `searchRestaurants` (filters +
   only safe dishes counted), `getMenu` (per-dish `safe_for_you`),
   `addToCart` (guardrail + closed + one-restaurant checks), `previewOrder`
   (issues the signed confirmation, 10-min expiry, flags > ₹2,000),
   `placeOrder` (verifies confirmation signature/user/expiry/replay +
   high-value re-confirm, re-checks guardrails), `trackOrder`/`cancelOrder`
   (simulator lifecycle by elapsed time, cancel-once rule).
6. **`lib/tools.ts`** — the 8 MCP tools with typed JSON schemas, one handler
   each, behind a single `callTool` path that validates arguments, counts
   metrics and normalizes errors. Web chat, REST and MCP all funnel here —
   that's why a guardrail can't exist on one surface and be missing on
   another.
7. **`lib/schemas.ts`** — zod validation for every REST body/query and MCP
   tool argument. Compatibility rules worth pointing at: unknown fields and
   legacy aliases (`q`, `dishId`, `orderId`) stay accepted, string
   numbers/booleans coerce, but genuinely malformed input fails with
   `VALIDATION_ERROR` + per-field details. Deliberate exception:
   `place_order.confirmation_id` is schema-optional so a missing
   confirmation surfaces as the guardrail code `CONFIRMATION_REQUIRED`, not
   a generic validation error.
8. **`lib/errors.ts` + `lib/http.ts`** — one error envelope everywhere:
   `{error:{code,message,request_id,details?}}`. `errors.ts` maps codes to
   HTTP statuses (legacy domain codes stay 400 for contract compatibility —
   don't "fix" them without a version bump); `http.ts` adds `X-Request-Id`,
   logs and counts every response, parses bodies safely, and owns the
   `/mcp` CORS policy (permissive origin is safe there: bearer tokens, no
   cookies).
9. **`lib/logger.ts` + `lib/metrics.ts` + `lib/ratelimit.ts`** — the
   observability/abuse layer. Logger: one JSON object per line, request ids
   (inbound `X-Request-Id` honoured if sane), secret-looking fields redacted
   by key name. Metrics: real per-instance counters on `globalThis` (tool
   calls/errors, guardrail blocks by code, orders, HTTP/tool latency) behind
   `GET /api/metrics` and the `/metrics` dashboard — the payload itself says
   "per-instance, resets on cold start". Rate limiter: token buckets
   (eval token 60/min/IP, MCP 300/min/token, auth 30/min/IP, chat
   120/min/token) with `X-RateLimit-*` headers and `429 + Retry-After`;
   bearer tokens are SHA-256-hashed before use as bucket keys.
10. **`lib/openapi.ts`** — the OpenAPI 3.1 document served at
    `/api/openapi.json`: REST paths plus the 8 MCP tools under `x-mcp-tools`,
    so one spec describes both surfaces. It's the only API response allowed
    public caching; everything else is `no-store` (headers live in
    `next.config.mjs`: CSP, frame denial, `nosniff`, HSTS).
11. **`app/mcp/route.ts`** — Streamable HTTP JSON-RPC: `initialize`
    (protocol negotiation), `tools/list`, `tools/call`, `ping`,
    notifications → 202, Bearer auth → 401, rate limiting, CORS/`OPTIONS`.
    Tool errors return `isError: true` with a `{code, message}` pair in
    `structuredContent` so calling agents can self-correct instead of
    guessing.
12. **`app/api/`** — thin REST adapters over the same handlers:
    `eval/token` (the required contract: profile in, `{token}` out),
    `auth/signup|login`, `restaurants` + `restaurants/[id]/menu`, `cart`
    (GET/POST/DELETE), `orders` (preview/place/track/cancel actions),
    `profile`, `chat` (SSE), and the ops trio `health` / `metrics` /
    `openapi.json`. Auth itself is `lib/auth.ts` (demo login always works
    incognito; signed-up users are per-instance — say so out loud).
13. **`lib/agent.ts`** — the Genie brain: deterministic intent parser
    (budget/ETA/quantity/cuisine/spice/allergens, Hinglish + native-script
    keywords), ask-vs-act policy, search relaxation ladder (preference
    filters relax, guardrails never do), Why-this-dish + safety-audit
    events. No LLM key needed, ₹0 per run, and it can only act through
    `lib/tools.ts` — so swapping in an LLM later changes the planner, not
    the referee.
14. **`lib/i18n.ts`** — 5-language UI/reply strings (English, Hindi, Tamil,
    Telugu, Kannada) + Web Speech codes (en-IN, hi-IN, ta-IN, te-IN, kn-IN).
15. **`app/page.tsx`** — the product UI, five tabs (`chat | browse |
    favourites | orders | profile`): streaming SSE chat with tool-trace
    cards, live cart, confirmation button and tracking timeline; Browse with
    cuisine/veg/price/rating/city filters and a full-menu modal where
    guardrail-blocked adds explain why; Favourites and Orders persisted in
    localStorage; Profile editor that re-mints the token so guardrails
    enforce the new diet/allergens immediately. Plus toasts, skeletons,
    empty/error states, keyboard shortcuts (`/` chat, `Esc` close),
    accessible tablist/landmarks/focus, voice in/out, group-order link and
    preference memory. PWA shell: `app/layout.tsx` metadata +
    `public/manifest.webmanifest` + icons (installable; no offline cache
    yet — honest limitation).
16. **`app/metrics/`** — the `/metrics` dashboard: server page +
    `MetricsClient.tsx` polling `/api/metrics` for tool calls, guardrail
    blocks, latency, orders and the eval summary, auto-refreshing.
17. **`scripts/` + `tests/` + `.github/workflows/ci.yml`** — quality gates:
    `validate-data.mjs` (dataset integrity), `seed.mjs` (summary, or
    `--sql` for Postgres seed), `eval.mjs` (40 intents, `--limit N` for CI
    smoke, exits non-zero on violations or < 95% success), 21 integration
    tests (`backend.test.mjs` × 15, `mcp.test.mjs` × 6), and CI running
    lint → strict typecheck → validate-data → build → tests → eval smoke on
    every push/PR.

## Likely judge Q&A

- *Why does `confirmation_id` live in code?* Because prompts can be
  persuaded; a signed, expiring, user-bound token cannot be forged by the
  model or by injected menu text. `place_order` without it fails with
  `CONFIRMATION_REQUIRED` no matter who asks — try it live in MCP Inspector.
- *Why not an LLM agent?* Cost, reproducibility and safety placement. The
  deterministic parser makes evals exact (39/40, 0 violations, ₹0, ~17 ms
  local) and forces all safety into code. An LLM can replace `lib/agent.ts`
  later behind the identical tool handlers; the guardrails wouldn't move.
  (ADR-2.)
- *Ask vs act?* Ask when vague, conflicting with the user's own allergens,
  over an explicit budget, and always before ordering. Act when constraints
  are clear and a safe dish matches — with Why-this-dish shown. Preference
  filters relax on a ladder; guardrails never do.
- *One eval failure + fix?* Started 30/40. Failures were search too strict
  (cuisine absent in that city, Jain keyword not actionable). Added the
  relaxation ladder + keyword detection + explicit-budget refusal → 39/40,
  0 constraint violations. The remaining failure (#34, dessert under ₹150,
  Hyderabad, tree-nut allergy) is a genuinely impossible budget where
  refusing is correct behaviour — counted as a failure anyway.
- *How do you stop prompt injection from the dataset?* Descriptions are
  untrusted: `sanitizeDescription` strips instruction-like sentences before
  UI/model, tool results are structured data, and tests assert instruction
  text never leaks into search results. Even if text slipped through, it
  still couldn't add an allergen dish or skip confirmation — those checks
  don't read text.
- *Where's the database?* Deliberately not there yet. Signed self-contained
  ids make the order flow work across serverless instances at ₹0; the
  repository layer (`lib/repo/`) is the seam, with schema + seed SQL + swap
  steps written. What we lose today: durable accounts/history, cross-instance
  replay tombstones, revocation. (ADR-1 + ADR-4.)
- *Rate limits / metrics on serverless?* Per-instance, and labelled as such
  in the API payload and docs. They're abuse brakes sized so a 40-intent
  eval never trips them, not billing-grade caps; Redis behind the same
  interface is the upgrade. (ADR-5.)
- *What if two users / a forged token?* Tokens are HMAC-signed with
  constant-time verification; confirmations are bound to the issuing user;
  per-user isolation is tested. The known weak spots are demo-grade password
  hashing and no revocation list — both documented in `SECURITY.md`, both
  fixed by the DB swap + argon2.
- *How is this tested?* 21 HTTP/MCP integration tests against a real server
  (guardrails, confirmation/replay, injection, rate-limit headers, CORS,
  error envelope, 5-language parser, full order flow), 40-intent evals with
  a hard 0-violation gate, and CI running all of it on push/PR.
- *What next?* Postgres persistence behind `lib/repo`, a real LLM
  tool-calling planner behind the same guardrails, payments, rider
  tracking, service-worker offline PWA, Redis rate limits.

## Docs map

[README.md](README.md) (quickstart, API reference, MCP client config, eval
numbers, limitations) · [ARCHITECTURE.md](ARCHITECTURE.md) (components,
ADRs) · [SECURITY.md](SECURITY.md) · [CONTRIBUTING.md](CONTRIBUTING.md) ·
[CHANGELOG.md](CHANGELOG.md) · [lib/repo/README.md](lib/repo/README.md)
(Postgres swap).
