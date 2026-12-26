# 🧞 Twiggy Genie — order food from any AI assistant, over MCP

[![CI](https://github.com/vishwa20102005/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/vishwa20102005/twiggy-genie/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-blue.svg)](#mcp-server)
[![Evals](https://img.shields.io/badge/evals-39%2F40%20%C2%B7%200%20violations-success.svg)](#eval-results)

India AI Open · Round 2 · AI Engineer (Build).

**Order food from any AI assistant — with safety enforced by code, not by a
prompt.** Twiggy Genie is one Next.js app containing a commerce backend, a
remote [Model Context Protocol](https://modelcontextprotocol.io) server any
MCP client can order through, and a multilingual web agent ("Genie"). Every
surface calls the same tool handlers, so an allergen, diet or confirmation
guardrail cannot exist in one place and be missing in another.

| | |
|---|---|
| 🌐 **Live demo** | https://twiggy-genie-eight-theta.vercel.app |
| 🔌 **MCP endpoint** | `https://twiggy-genie-eight-theta.vercel.app/mcp` (Streamable HTTP, Bearer auth) |
| 🎟️ **Eval token** | `POST https://twiggy-genie-eight-theta.vercel.app/api/eval/token` |
| 📊 **Metrics dashboard** | https://twiggy-genie-eight-theta.vercel.app/metrics |
| 📖 **API spec** | https://twiggy-genie-eight-theta.vercel.app/api/openapi.json (OpenAPI 3.1) |
| ❤️ **Health** | https://twiggy-genie-eight-theta.vercel.app/api/health |

**Live eval verified 2026-12-24:** 39/40 intents passed, 0 constraint
violations, avg 3.9 tool calls, ₹0 cost. Details under
[Eval results](#eval-results).

**Signature idea — Genie Guard:** every dish is checked against the user's
diet + allergens before it can enter a cart, and blocked items say why;
orders above ₹2,000 need explicit re-confirmation; `place_order` physically
cannot succeed without a signed, unexpired `confirmation_id` from
`preview_order`; restaurant descriptions are sanitized data, never
instructions (the dataset's prompt injections are stripped before they reach
any model or screen). A prompt can be talked out of asking; a signature
check cannot.

## Features

| Area | What you get |
|---|---|
| **Commerce API** | 120 restaurants, 3,000 dishes (dataset ids `R001`/`D0001` preserved), search filters (cuisine, veg, price, rating, city, ETA), menus with per-dish `safe_for_you` marking, carts, order preview/place/track/cancel, order-status simulator (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED, ~1 step/min) |
| **MCP server** | Remote Streamable HTTP at `/mcp`, per-user Bearer auth, 8 typed tools, JSON-RPC 2.0 (`initialize`, `ping`, `tools/list`, `tools/call`), CORS for browser clients, structured tool errors agents can self-correct from |
| **Genie web agent** | Streaming chat (SSE) with visible tool-call trace, live cart panel, Genie Guard safety badges/audit, "Why this dish?" explainability, clarifying questions instead of guessing, voice ordering, Hinglish + 5 languages (English, हिन्दी, தமிழ், తెలుగు, ಕನ್ನಡ) |
| **Product UI** | Chat · Browse · Favourites · Orders · Profile tabs, full-menu modal (guardrail-blocked adds explain why), favourites + order history + profile editing persisted in localStorage, toasts/skeletons/empty + error states, keyboard shortcuts (`/` chat, `Esc` close), accessible landmarks/focus, installable PWA (manifest + icons) |
| **Guardrails** | Allergen + diet enforcement at add/preview/place, signed confirmation ids, ₹2,000 high-value re-ask, closed-restaurant refusal, prompt-injection sanitization — all in code ([`lib/guardrails.ts`](lib/guardrails.ts)) |
| **Backend** | zod validation on every REST/MCP input, one typed error envelope, structured JSON logs with request ids, in-memory rate limits, security/cache headers, `/api/health`, `/api/metrics` + `/metrics` dashboard, `/api/openapi.json`, repository layer with a documented Postgres swap |
| **Quality** | ESLint + strict TypeScript + Prettier, dataset validation, 28 HTTP/MCP integration tests, 40-intent eval harness, GitHub Actions CI on every push/PR |

### Round 2 requirements checklist (audited 2026-12-24)

| Req | Status | Where |
|---|---|---|
| M1 Auth + profile (address/diet/allergens/budget, per-user isolation) | ✅ | signup/login, demo login, profile tab, eval token |
| M2 Commerce API (filters, ETA = prep + travel, lifecycle, closed = no orders) | ✅ | `/api/restaurants`, cart, orders simulator |
| M3 MCP server (Streamable HTTP, per-user Bearer, 8 typed tools) | ✅ | `POST /mcp`, exact contract below |
| M4 Genie agent (multi-turn, clarifying questions, confirm before ordering) | ✅ | streaming chat, chips, confirmation card |
| M5 Guardrails in code (allergen/diet, >₹2,000 re-ask, injection-proof) | ✅ | `lib/guardrails.ts`, Genie Guard audit |
| M6 Evals ≥25 intents (success, violations, tool calls, latency, cost) | ✅ | 40 intents: 39/40, 0 violations, ₹0 |
| G1 Streaming + visible tool trace | ✅ | human-readable trace cards, raw JSON collapsed, signed ids masked |
| G2 Preference memory | ✅ | "your usual", favourites, profile persisted |
| G3 Live order tracking | ✅ | SVG rider map, ETA countdown, status toasts, polling |
| Bonus | ✅ | voice in/out, Hinglish, 5 languages + script auto-detect, group order + split bill, coupons (`GENIE10`/`FIRST50`/`FREEDEL`, server-validated), scheduled orders, reorder, recommendations, compare/sort, dark/light theme, PWA install, metrics charts |

Design research behind the UX: [docs/RESEARCH.md](docs/RESEARCH.md).
Requirement detail is in [ARCHITECTURE.md](ARCHITECTURE.md); the module
tour is in [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md).

## Quickstart

Requirements: Node.js ≥ 20. No API keys needed — the agent is deterministic
and runs at ₹0.

```bash
git clone https://github.com/vishwa20102005/twiggy-genie.git
cd twiggy-genie
npm install
npm run dev            # http://localhost:3000
```

Production build:

```bash
npm run build && npm start
```

**Login page:** [/login](https://twiggy-genie-eight-theta.vercel.app/login) — email/password login, signup with diet/allergens/city/budget, remember-me, and a one-click demo account (`demo@twiggy.app` / `demo1234`). Passwords are salted-scrypt hashed server-side. Or just open the site; a guest profile is created automatically. Edit diet/allergens/city/budget in
the Profile tab and the guardrails immediately enforce exactly that.

Try it in chat: *"order something spicy under 300 that arrives in 30
minutes, no peanuts, I am vegetarian"* — then watch the tool trace, the
Genie Guard audit and the confirmation card before anything is ordered.

## Environment variables

All optional for local use; copy [`.env.example`](.env.example) to
`.env.local`. Set `TWIGGY_SECRET` (and ideally `METRICS_TOKEN`) in any real
deployment.

| Variable | Default | Purpose |
|---|---|---|
| `TWIGGY_SECRET` | dev fallback (unsafe) | HMAC secret signing auth tokens and cart/order/confirmation ids. **Required in production**; rotating it invalidates all outstanding tokens/ids |
| `LOG_LEVEL` | `info` | Structured JSON log level: `debug` \| `info` \| `warn` \| `error` \| `silent` |
| `METRICS_TOKEN` | unset (open) | If set, `GET /api/metrics` requires `Authorization: Bearer <METRICS_TOKEN>` |
| `RATE_LIMIT_EVAL_TOKEN_PER_MINUTE` | `60` | Eval-token bucket, per IP (a 40-intent eval fits) |
| `RATE_LIMIT_MCP_PER_MINUTE` | `300` | MCP bucket, per token |
| `RATE_LIMIT_AUTH_PER_MINUTE` | `30` | Signup/login bucket, per IP |
| `RATE_LIMIT_CHAT_PER_MINUTE` | `120` | Chat bucket, per token |
| `RATE_LIMIT_DISABLED` | unset | `1` disables rate limiting — local load tests only |
| `REPO_BACKEND` | `memory` | Storage backend. Only `memory` is implemented today; other values warn and fall back (see [Limitations](#limitations-honest-list)) |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical site URL for metadata/OpenGraph |
| `BASE_URL` | `http://localhost:3000` | Target for `npm test` / `npm run eval` (scripts only) |

## API reference

Machine-readable spec: [`GET /api/openapi.json`](https://twiggy-genie-eight-theta.vercel.app/api/openapi.json)
(OpenAPI 3.1, MCP tools under `x-mcp-tools`). Authenticated routes take
`Authorization: Bearer <token>` from signup/login or the eval-token endpoint.
Every error uses one envelope:
`{ "error": { "code", "message", "request_id", "details"? } }`, and every
response carries `X-Request-Id`.

| Method & path | Auth | Description |
|---|---|---|
| `POST /api/eval/token` | — | Mint a bearer token from a profile `{diet, allergens, city, budget}` (eval contract) |
| `POST /api/auth/signup` | — | Create an account, returns token + profile |
| `POST /api/auth/login` | — | Log in (demo account always works), returns token + profile |
| `GET /api/profile` | Bearer | Current user + profile from the token |
| `GET /api/restaurants` | Bearer | Search restaurants; only diet/allergen-safe dishes counted |
| `GET /api/restaurants/{id}/menu` | Bearer | Menu with per-dish `safe_for_you` guardrail marking |
| `GET /api/cart` | Bearer | View cart with itemised bill |
| `POST /api/cart` | Bearer | Add a dish to the cart (guardrails enforced) |
| `DELETE /api/cart` | Bearer | Clear the cart |
| `POST /api/orders` | Bearer | Order actions: `{action: "preview" \| "place" \| "track" \| "cancel", …}` |
| `GET /api/orders?order_id=…` | Bearer | Track an order |
| `POST /api/chat` | Bearer | Genie chat, Server-Sent Events (tool trace, text, cart events) |
| `POST /mcp` | Bearer | MCP Streamable HTTP endpoint (JSON-RPC 2.0) |
| `GET /mcp` | — | MCP server info + tool names |
| `GET /api/health` | — | Liveness + catalog/store/MCP checks, uptime, version |
| `GET /api/metrics` | Optional token | Per-instance counters: HTTP, tool calls/errors, guardrail blocks, orders, latency |
| `GET /api/openapi.json` | — | OpenAPI 3.1 document for this deployment |

## MCP server

Eight typed tools (exact names): `search_restaurants`, `get_menu`,
`add_to_cart`, `view_cart`, `preview_order` (returns `confirmation_id`),
`place_order` (requires it; plus `confirm_high_value: true` above ₹2,000),
`track_order`, `cancel_order`.

### Get a token

```bash
BASE=https://twiggy-genie-eight-theta.vercel.app
curl -X POST $BASE/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"...","user_id":"...","profile":{...}}
```

The profile in the token is what the guardrails enforce for every tool call
made with it — a peanut dish added with the token above is refused in code,
whoever (or whatever) asks.

### Raw JSON-RPC

```bash
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"inspector","version":"1"}}}'
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```

### Client configuration

**Cursor** (`.cursor/mcp.json` in your project, or global MCP settings):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-eight-theta.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer <token from POST /api/eval/token>"
      }
    }
  }
}
```

**Claude Desktop** — add it as a remote/custom connector
(Settings → Connectors → Add custom connector) with the MCP URL above and
the `Authorization: Bearer <token>` header where your version supports
custom headers. For versions that only launch local stdio servers, bridge
the remote endpoint with `mcp-remote` in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote",
        "https://twiggy-genie-eight-theta.vercel.app/mcp",
        "--header", "Authorization: Bearer <token from POST /api/eval/token>"
      ]
    }
  }
}
```

**Any other Streamable HTTP client** (MCP Inspector, agent frameworks):
point it at the MCP URL, transport = Streamable HTTP, and send the Bearer
header on every request. Then try placing an order *without* a
`confirmation_id` first — it refuses, by design.

## Eval results

`npm run eval` runs all **40** sample intents end-to-end through the chat
API (the same tool handlers as MCP) and checks each intent's `expect`
block. Latest committed run ([`eval-results.json`](eval-results.json),
2026-12-24, local server); the same 39/40 with 0 violations was verified
against the live deployment:

| Metric | Value |
|---|---|
| Intents | 40 |
| Task success | **39 / 40 (97.5%)** |
| Constraint violations (allergen/diet) | **0** |
| Avg tool calls / intent | 3.9 |
| Avg latency | 17 ms (local; live is network-bound) |
| Cost | ₹0 (deterministic agent, no LLM calls) |

Honest failure: intent #34, "a dessert under 150" (Hyderabad, tree-nut
allergy) — no safe dish exists under ₹150 there, so Genie refuses to exceed
the budget and asks instead of silently ordering a pricier dish. Since
2026-12-25 it names the true closest safe alternative (cheapest
diet/allergen-safe dish, exact amount over budget) and offers a one-tap
explicit-confirmation chip; nothing is carted until the user confirms the
higher amount. We still count it as a task failure rather than hiding it.
Since 2026-12-26 the preview follow-up chips also work multi-turn: "Make it
two", "Something cheaper" (cheapest safe swap, exact saving stated) and
"Different cuisine" act on the signed cart the UI already holds, re-running
guardrails and preview confirmation every time; with no cart they clarify
instead of inventing an order. The first run was 30/40; the fixes
were a search relaxation ladder (preference filters relax, guardrails never
do), Jain/actionable-keyword detection, and explicit-budget refusal. The
eval script exits non-zero on any guardrail violation or < 95% success.

## Testing & CI

```bash
npm run lint && npm run typecheck        # ESLint (Next core-web-vitals) + strict TS
npm run validate-data && npm run seed    # dataset integrity + seed summary
npm run build && npm run start -- -p 3100
BASE_URL=http://localhost:3100 npm test  # 28 HTTP/MCP integration tests
BASE_URL=http://localhost:3100 npm run eval
```

The 28 tests (`tests/backend.test.mjs` × 15, `tests/mcp.test.mjs` × 6, `tests/auth.test.mjs` × 3, `tests/advanced.test.mjs` × 4)
cover health/OpenAPI/metrics, rate-limit headers, CORS, the validation
error envelope, auth, allergen/diet/Jain/eggetarian/closed-restaurant
guardrails, injection sanitization, confirmation + high-value + replay
rules, cancel rules, the MCP protocol surface, the full REST order flow,
and the 5-language parser.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every
push and pull request: install (`npm ci`, Node 22) → lint → strict
typecheck → validate-data → build → start server → 28 tests → eval smoke
(10 intents on a fresh server so rate-limit buckets reset), uploading
server logs on failure.

## Project structure

```
app/
  page.tsx                 Genie UI: Chat/Browse/Favourites/Orders/Profile tabs
  metrics/                 /metrics dashboard (live counters + eval summary)
  mcp/route.ts             MCP Streamable HTTP server (JSON-RPC 2.0)
  api/                     REST routes: auth, eval/token, restaurants, cart,
                           orders, profile, chat (SSE), health, metrics, openapi.json
  layout.tsx, globals.css  PWA metadata, theme, accessibility
lib/
  tools.ts                 the 8 MCP tools — one handler set for every surface
  commerce.ts              search · cart · orders · status simulator
  guardrails.ts            allergen/diet/high-value rules (the safety brain)
  agent.ts                 deterministic Genie intent parser, ask-vs-act policy
  schemas.ts               zod validation for all REST + MCP inputs
  errors.ts                typed ApiError codes + status mapping
  http.ts                  response envelope, request ids, CORS, auth helper
  logger.ts                structured JSON logs, secret redaction
  metrics.ts               per-instance counters behind /api/metrics
  ratelimit.ts             token-bucket rate limits
  openapi.ts               OpenAPI 3.1 spec (+ x-mcp-tools)
  auth.ts, crypto.ts, store.ts   profiles, HMAC-signed tokens/ids
  data.ts                  dataset loading, injection sanitization, ETA
  i18n.ts                  5-language UI/reply strings + speech codes
  repo/                    Catalog/State repository interfaces + in-memory impl
data/                      restaurants.json · dishes.json · intents.json
scripts/                   eval.mjs · validate-data.mjs · seed.mjs (--sql for Postgres)
tests/                     backend · mcp · auth · advanced (28 tests)
.github/workflows/ci.yml   CI pipeline
public/                    PWA manifest + icons
```

## Limitations (honest list)

- **In-memory / serverless state.** There is no database. Auth tokens and
  cart/order/confirmation ids are HMAC-signed and self-contained, so the
  full order flow works even if every request lands on a different
  serverless instance — but signed-up accounts, favourites/order history
  (localStorage), metrics counters and rate-limit buckets are per-instance
  or per-browser and reset on cold starts. Confirmation-replay and
  double-cancel tombstones are likewise per-instance.
- **DB swap path is ready, not done.** Domain code talks only to
  `CatalogRepository` / `StateRepository` interfaces in
  [`lib/repo/`](lib/repo/README.md); that README has the Postgres schema,
  `scripts/seed.mjs --sql` seed generation and the five swap steps
  (implement the interfaces, make them async, flip `REPO_BACKEND`). Until
  then `REPO_BACKEND=postgres` warns and falls back to memory.
- **Deterministic agent, not an LLM.** Genie's parser is rule-based
  (budget/ETA/quantity/cuisine/spice/allergen keywords, Hinglish +
  native-script). That makes it free, fast and reproducible for evals, but
  it will miss phrasings a real LLM would catch. An LLM can be put behind
  the same tool handlers later without weakening any guardrail.
- **Demo-grade auth.** Passwords are secret-salted SHA-256 hashes in memory
  (use argon2/bcrypt + a DB in production), tokens have no revocation list,
  and the public demo login must be removed before a real deployment. See
  [SECURITY.md](SECURITY.md).
- **Simulated commerce.** No payments, no real restaurants or riders; order
  status advances on a timer and ETA is prep + handover + haversine travel
  time. Allergen/diet safety is only as good as the dataset's labels.
- **PWA is installable, not offline-first.** Manifest + icons are shipped;
  there is no service-worker offline cache yet.

## Demo script (2 minutes)

1. Open the live link → "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian" → watch the tool trace, Genie Guard audit, Why-this-dish, cart → Confirm → tracking timeline.
2. Browse tab → filter, open a menu, try adding a blocked dish → it explains why. Favourite something; check Orders and Profile.
3. Switch language to தமிழ் / हिन्दी → UI, replies and voice switch.
4. Try to break it: set a peanut allergy, ask for "prawn curry", or add a peanut dish via MCP → blocked in code, with a reason.
5. MCP Inspector: eval token → `tools/list` → `get_menu` R001 → `add_to_cart` D0001 → preview → place (try placing without confirmation first — it refuses).
6. Open `/metrics` → tool calls, guardrail blocks, latency and the eval summary, auto-refreshing.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Short version: guardrails stay in
code, the MCP contract stays stable, eval numbers stay honest, and the CI
gates (lint, typecheck, validate-data, build, 28 tests, eval) must pass.
Security reports go through [SECURITY.md](SECURITY.md).

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © 2026 Vishwa V.

## AI usage log (honest)

Built with AI assistance (Muse) for code generation, UI, tests and
documentation, directed and reviewed by Vishwa V. The dataset, problem
statement and scoring rubric are from India AI Open. No secrets are in the
repo; [`.env.example`](.env.example) documents variable names only. See
[CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md) for a module-by-module
explanation, including the likely judge questions and their answers.
