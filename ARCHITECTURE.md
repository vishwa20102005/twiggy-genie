# Architecture — Twiggy Genie

One Next.js app, three surfaces (web agent, REST API, MCP server), one set
of tool handlers, guardrails in code. This document explains the components,
the data/state model, and — in [Architecture decision records](#architecture-decision-records) —
why the non-obvious choices were made and what they cost.

```mermaid
flowchart TB
  subgraph Clients
    A[Any AI assistant<br/>Claude / Cursor / MCP Inspector]
    G[Genie web UI<br/>Chat · Browse · Favourites · Orders · Profile<br/>PWA, 5 languages, voice]
    R[REST clients / eval harness]
  end

  A -->|MCP Streamable HTTP<br/>JSON-RPC 2.0, Bearer| M[app/mcp/route.ts]
  G -->|SSE chat + REST| API[app/api/* routes]
  R --> API
  G -.->|auto-refresh| MET[app/metrics<br/>dashboard]

  M --> MW[Cross-cutting layer<br/>zod schemas · rate limits · typed errors<br/>JSON logs + request ids · metrics counters]
  API --> MW
  MW --> T[lib/tools.ts<br/>8 typed tools, one handler set]
  T --> C[lib/commerce.ts<br/>search · cart · orders · simulator]
  AG[lib/agent.ts<br/>deterministic parser, ask-vs-act] --> T
  API --> AG
  C --> GR[lib/guardrails.ts<br/>diet · allergen · ₹2000 · confirmation]
  C --> REPO[lib/repo/<br/>CatalogRepository · StateRepository]
  REPO --> D[(data/*.json<br/>120 restaurants · 3,000 dishes)]
  REPO --> S[In-memory state +<br/>HMAC-signed self-contained ids<br/>lib/store.ts · lib/crypto.ts]
  MW --> OBS[/api/health · /api/metrics<br/>/api/openapi.json/]
  MET --> OBS
```

## Why one Next.js app?

Vercel-friendly, ₹0, one deploy for UI + API + MCP. The web agent and
external MCP clients call the **identical** tool handlers
([`lib/tools.ts`](lib/tools.ts)), so a guardrail cannot exist in one surface
and be missing in another. The REST routes are thin adapters over the same
handlers/domain functions.

## Components

| Component | Responsibility |
|---|---|
| `app/page.tsx` | Genie UI: Chat (streaming SSE, tool trace, cart, confirmation, tracking), Browse (filters + menu modal), Favourites, Orders, Profile tabs; localStorage persistence; voice; keyboard shortcuts; a11y landmarks |
| `app/metrics/` | Live dashboard over `/api/metrics` + eval summary, auto-refresh |
| `app/mcp/route.ts` | Streamable HTTP JSON-RPC: `initialize` (protocol negotiation), `tools/list`, `tools/call`, `ping`, notifications → 202, Bearer auth → 401, CORS/`OPTIONS` |
| `app/api/*` | REST adapters: auth, eval token, restaurants/menu, cart, orders, profile, chat (SSE), health, metrics, OpenAPI |
| `lib/tools.ts` | The 8 MCP tools with typed schemas; single `callTool` path incl. validation + metrics |
| `lib/commerce.ts` | Business logic: search (only safe dishes counted), menu, cart, preview/place/track/cancel, status simulator, ETA |
| `lib/guardrails.ts` | Allergen normalization, diet rules, refusal reasons, ₹2,000 limit |
| `lib/agent.ts` | Deterministic intent parser, ask-vs-act policy, search relaxation ladder, Why-this-dish + safety-audit events |
| `lib/schemas.ts` | zod schemas for every REST/MCP input (aliases + string coercion preserved) |
| `lib/errors.ts` / `lib/http.ts` | Typed `ApiError` codes → HTTP status; `{error:{code,message,request_id}}` envelope; request ids; CORS |
| `lib/logger.ts` / `lib/metrics.ts` | Structured JSON logs with secret redaction; per-instance counters (tool calls, guardrail blocks, orders, latency) |
| `lib/ratelimit.ts` | Token-bucket rate limits with `X-RateLimit-*` + `429/Retry-After` |
| `lib/openapi.ts` | OpenAPI 3.1 spec, MCP tools under `x-mcp-tools` |
| `lib/auth.ts` / `lib/crypto.ts` / `lib/store.ts` | Profiles, HMAC-signed tokens/ids, password hashing |
| `lib/data.ts` | Dataset loading/indexing, injection sanitization, haversine ETA |
| `lib/i18n.ts` | 5-language UI/reply strings + speech codes |
| `lib/repo/` | `CatalogRepository` / `StateRepository` interfaces + in-memory implementations; Postgres swap guide |
| `scripts/` | `eval.mjs` (40 intents), `validate-data.mjs`, `seed.mjs` (`--sql` emits Postgres seed) |
| `tests/` | 21 HTTP/MCP integration tests (`backend.test.mjs`, `mcp.test.mjs`) |

## Data model

- `Restaurant {id R001, name, city, cuisine, description(untrusted), lat, lng, rating, open_hours, is_open, price_band}`
- `Dish {id D0001, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens[], price, prep_minutes, rating}`
- `Profile {diet: veg|jain|eggetarian|nonveg, allergens[], city, budget, address}` — carried inside the signed auth token.
- `Cart {user_id, restaurant_id, items[{dish_id, quantity}]}` — one restaurant per cart.
- `Order {user_id, restaurant, items snapshot, total, eta, placed_at, cancelled_at}` — status derived from elapsed time by the simulator: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED (~1 step/minute so judges can watch it move).

**ETA:** `prep_minutes + 4 min handover + haversine(restaurant, city centre/user coords) / 22 km/h`.

## Requirement status

| Requirement | Status |
|---|---|
| M1 Auth + profile (diet/allergens/budget/address, per-user isolation) | ✅ signup/login + eval token + demo login |
| M2 Commerce API (filters, ETA = prep + travel, lifecycle simulator, closed restaurants) | ✅ |
| M3 MCP server (typed schemas, per-user auth, confirmation flow) | ✅ Streamable HTTP `/mcp` |
| M4 Genie agent (multi-turn, clarifying questions, confirm before order) | ✅ streaming chat + tool trace |
| M5 Guardrails in code (allergen, diet, ₹2,000 re-ask, injection-proof) | ✅ `lib/guardrails.ts` |
| M6 Evals ≥ 25 intents with honest numbers | ✅ all 40 — 39/40, 0 violations (README) |
| G1 Streaming + readable tool trace | ✅ SSE |
| G2 Preference memory ("your usual") | ✅ localStorage + profile |
| G3 Live order tracking | ✅ timeline + refresh (simulator ~1 step/min) |
| Bonus: voice in/out, Hinglish, 5 languages, group order link, Why-this-dish, safety audit, Browse/Favourites/Orders/Profile tabs, PWA, `/metrics`, OpenAPI, CI | ✅ |

## Guardrails (M5) — in code, not prompt

[`lib/guardrails.ts`](lib/guardrails.ts) + checks in
[`lib/commerce.ts`](lib/commerce.ts) at add, preview **and** place time:

1. **Allergen:** normalized names (peanuts/groundnut → peanut, prawn →
   shellfish…) — refusal with reason.
2. **Diet:** veg / Jain (veg + `jain_friendly`) / eggetarian / nonveg.
3. **Closed restaurants** cannot take orders.
4. **Total > ₹2,000:** `preview_order` flags it; `place_order` requires
   `confirm_high_value=true`.
5. **Confirmation:** `place_order` requires a signed, unexpired (10 min),
   same-user `confirmation_id` from `preview_order`. Forged/expired/
   other-user ids are rejected; a used confirmation is tombstoned on the
   serving instance. **Why in code?** A prompt can be talked out of asking;
   a signature check cannot.
6. **Prompt injection:** restaurant descriptions are sanitized
   (`sanitizeDescription` in [`lib/data.ts`](lib/data.ts)) before reaching
   UI/model; instructions in data are treated as data.

See [SECURITY.md](SECURITY.md) for the full security posture and reporting.

## Agent ask-vs-act policy

Ask when: the request is vague ("something nice", "make it two"), the
requested food conflicts with the user's own allergens (offer a safe
alternative), an explicit budget can't be met safely, and **always** before
placing an order. Act when: constraints are clear and a safe dish matches —
then show Why-this-dish (budget/ETA/rating/spice/guard breakdown) and the
confirmation card. Search uses a relaxation ladder for *preference* filters
(exact dish → cuisine → budget → any safe dish); guardrails are never
relaxed.

## Multilingual

UI + agent replies + Web Speech (en-IN, hi-IN, ta-IN, te-IN, kn-IN) in
English/Hindi/Tamil/Telugu/Kannada; the parser understands romanized +
native-script keywords (spicy/veg/budget/allergen terms). Dish/restaurant
names stay as data.

## Backend hardening

- **Validation:** zod schemas for all REST + MCP inputs
  ([`lib/schemas.ts`](lib/schemas.ts)), enforced in the single `callTool`
  path so MCP and Genie chat cannot diverge. Aliases and string-coercion
  preserved for contract compatibility; `place_order` without
  `confirmation_id` deliberately bypasses schema-requiredness so the
  guardrail code `CONFIRMATION_REQUIRED` fires instead of a generic
  validation error.
- **Errors/logging/metrics:** typed `ApiError` +
  `{error:{code,message,request_id,details?}}` envelope
  ([`lib/errors.ts`](lib/errors.ts)); structured JSON logs with request ids
  and secret redaction ([`lib/logger.ts`](lib/logger.ts)); real in-memory
  counters at `/api/metrics` (tool calls/errors, guardrail blocks, orders,
  latency) rendered by the `/metrics` dashboard; `/api/health` liveness;
  `/api/openapi.json` (OpenAPI 3.1, MCP tools under `x-mcp-tools`).
- **Rate limits:** token buckets ([`lib/ratelimit.ts`](lib/ratelimit.ts)) —
  eval token 60/min/IP, MCP 300/min/token, auth 30/min/IP, chat
  120/min/token; `X-RateLimit-*` headers, `429 + Retry-After`. Per-instance
  on serverless (ADR-5). CORS/`OPTIONS` on `/mcp`.
- **Headers:** CSP + framing/sniffing/HSTS protections and cache policy in
  [`next.config.mjs`](next.config.mjs) (`no-store` API/MCP; OpenAPI spec
  publicly cacheable).
- **Repository layer:** [`lib/repo/`](lib/repo/README.md) interfaces
  (`CatalogRepository`, `StateRepository`) with in-memory implementations
  wrapping the bundled dataset and signed-id state; Postgres schema, seed
  SQL (`scripts/seed.mjs --sql`) and swap steps in `lib/repo/README.md`.
- **Tooling/CI:** ESLint flat config (`eslint-config-next`), Prettier,
  strict TypeScript, `lint`/`typecheck`/`format`/`validate-data`/`seed`
  scripts, and GitHub Actions
  ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) running lint →
  typecheck → validate-data → build → tests → eval smoke on push/PR.

## Architecture decision records

### ADR-1: Stateless signed ids instead of server-side sessions

**Decision.** Auth tokens, cart ids, order ids and confirmation ids are
HMAC-SHA256-signed, self-contained payloads
([`lib/crypto.ts`](lib/crypto.ts), [`lib/store.ts`](lib/store.ts)). The
profile travels inside the token; a cart/order id carries its own state.
In-memory maps are only a warm cache.

**Context.** The app deploys to serverless (Vercel, ₹0), where consecutive
requests may land on different instances with no shared memory. A
session-store design would randomly lose carts between `add_to_cart` and
`preview_order` unless a database/Redis were provisioned.

**Consequences.** The full flow `eval/token → search → add → view →
preview → place → track` works across instances with zero infrastructure.
Costs: no token revocation (rotate `TWIGGY_SECRET` to invalidate
everything), payload size in ids, and per-instance-only tombstones for
confirmation replay / double-cancel. Signed-up accounts don't persist
across cold starts; demo login and eval tokens always work. This is the
right trade for a ₹0 demo and the wrong one for production accounts —
hence ADR-4.

### ADR-2: Deterministic agent instead of an LLM

**Decision.** Genie's brain ([`lib/agent.ts`](lib/agent.ts)) is a
deterministic intent parser (budget/ETA/quantity/cuisine/spice/allergens,
Hinglish + native-script keywords) with an explicit ask-vs-act policy, not
an LLM call. No API key is required and every eval run costs ₹0.

**Context.** The rubric rewards task success, constraint safety and honest
cost/latency numbers. An LLM would add per-call cost, latency variance and
non-reproducible evals, and — critically — would tempt putting safety in
the prompt.

**Consequences.** Evals are reproducible (39/40, 0 violations, ~17 ms avg
locally) and the system works offline of any model provider. The parser
will miss phrasings an LLM would catch; that shows up as a clarifying
question, not an unsafe order. Because the agent only ever calls the same
`lib/tools.ts` handlers, an LLM tool-calling layer can replace
`lib/agent.ts` later with guardrails unchanged — the architecture treats
the model as an untrusted planner and the server as the referee.

### ADR-3: Guardrails in code, never in the prompt

**Decision.** Allergen, diet, closed-restaurant, high-value and
confirmation checks are deterministic server functions
([`lib/guardrails.ts`](lib/guardrails.ts),
[`lib/commerce.ts`](lib/commerce.ts)) executed on every surface. Untrusted
text (restaurant descriptions) is sanitized before it can reach a model or
screen.

**Context.** MCP means *other people's* agents — with prompts we don't
control and menu text that contains injections — place the orders. Any
safety rule expressed only in our prompt protects only our chat UI.

**Consequences.** A model cannot be persuaded, jailbroken or injected past
a check it never sees; refusals carry machine-readable codes
(`GUARDRAIL`, `CONFIRMATION_REQUIRED`, …) so calling agents can
self-correct. The cost is rigidity: rules must be coded per constraint
type, and safety is bounded by dataset label quality. We accept that —
for allergens, a boring refusal beats a creative one.

### ADR-4: Repository layer now, database later

**Decision.** Domain code (`commerce`, `auth`, `agent`) depends only on
`CatalogRepository` / `StateRepository` interfaces
([`lib/repo/types.ts`](lib/repo/types.ts)); today both are in-memory
(bundled JSON catalog + per-instance state). The Postgres schema, seed
generation and swap steps are written down in
[`lib/repo/README.md`](lib/repo/README.md); `REPO_BACKEND` is the single
switch and unknown values fall back to memory with a warning.

**Context.** A database is unnecessary for the core flow (ADR-1) but
necessary for cross-device history, revocation, admin reporting and
durable accounts. Adding one now would cost money/complexity the ₹0 brief
forbids; ignoring the seam would make it a rewrite later.

**Consequences.** The swap is mechanical: implement two interfaces, make
them async, add `await` in two files, flip the env var — no handler,
guardrail or MCP changes, and signed ids keep decoding. Until then, the
honest limitations in the README apply.

### ADR-5: Per-instance rate limiting (and metrics)

**Decision.** Rate limits are in-memory token buckets keyed by IP or hashed
token ([`lib/ratelimit.ts`](lib/ratelimit.ts)); metrics are in-memory
counters ([`lib/metrics.ts`](lib/metrics.ts)). Both are explicitly
documented as per-instance in code, API payloads and docs.

**Context.** A hard global cap needs shared state (Redis/Upstash) — another
service, another key, against the ₹0/zero-setup brief. The limits exist as
abuse brakes (credential stuffing, token minting, runaway agents), sized so
legitimate eval traffic (40 tokens, ~156 tool calls) never trips them.

**Consequences.** On serverless the effective fleet limit is
`limit × instances`, and counters reset on cold start — acceptable for
abuse protection and demo observability, not for billing or SLOs. The
interface is the seam: move buckets to Redis and ship the structured logs
to a metrics backend when either becomes load-bearing.

## Testing

- `tests/mcp.test.mjs` — 6 integration tests (contract, 401, confirmation
  refusal, allergen block, full flow, injection strip).
- `tests/backend.test.mjs` — 15 tests: health/OpenAPI/metrics, rate-limit
  headers, CORS, validation envelope, auth, allergen/diet/Jain/eggetarian/
  closed guardrails, injection sanitization, confirmation + high-value +
  replay, cancel rules, MCP protocol, REST flow, 5-language parser via
  `/api/chat`.
- `scripts/eval.mjs` — all 40 intents (`--limit N` for a CI smoke subset),
  honest metrics in README + `eval-results.json`; exits non-zero on
  guardrail violations or < 95% task success.
- CI (`.github/workflows/ci.yml`) runs all of the above gates on push/PR.
