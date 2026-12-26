# Changelog

All notable changes to Twiggy Genie are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Working multi-turn follow-ups (2026-12-26): the preview chips "Make it
  two", "Something cheaper" and "Different cuisine" now act on the current
  cart instead of dead-ending in a clarifying question. The UI passes the
  signed cart id it already holds, so follow-ups work across serverless
  instances; "cheaper" swaps to the cheapest diet/allergen-safe dish below
  the current price (same cuisine preferred) and states the exact saving,
  "different cuisine" picks the best-rated safe dish from another cuisine
  within the profile budget, and every change re-runs guardrails plus
  preview confirmation. A standalone follow-up with no cart still asks a
  clarifying question and never invents an order. The over-budget
  closest-safe-alternative is now also rendered as a human-readable card
  (dish, budget, exact overage, "nothing carted yet"). Regression test added
  (28/28 tests; evals stay 39/40 with 0 constraint violations).
- Closest-safe-alternative fallback (2026-12-25): when nothing safe fits the
  stated budget, Genie now names the true cheapest diet/allergen-safe dish,
  the exact amount over budget, and a one-tap explicit-confirmation chip —
  instead of a dead end. Guardrails are never relaxed and nothing is added
  to a cart until the user confirms the higher amount. Regression test added
  (27/27 tests; evals stay 39/40 with 0 constraint violations — intent #34
  remains an honest failure because no cart is created pre-confirmation).
- Dedicated `/login` page: login/signup tabs (diet, allergens, city, budget),
  one-click demo, show/hide password, remember-me session, nav user chip +
  logout, multilingual (en/hi/ta/te/kn); passwords upgraded to salted scrypt.
- Product documentation: `LICENSE` (MIT), `SECURITY.md`, `CONTRIBUTING.md`,
  this changelog, architecture decision records in `ARCHITECTURE.md`, and an
  expanded `README.md` (badges, API reference, MCP client configuration,
  environment table, limitations) and `CODE_WALKTHROUGH.md`.

## [1.0.0] — 2026-12-24

First complete release for India AI Open, Round 2 (AI Engineer — Build).

### Added
- **Commerce API** — search/browse 120 restaurants and 3,000 dishes from the
  provided dataset (ids `R001`/`D0001` preserved), menus with per-dish
  `safe_for_you` marking, carts, order preview/place/track/cancel, and an
  order-status simulator (PLACED → DELIVERED, ~1 step/minute).
- **MCP server** — remote Streamable HTTP at `/mcp` with per-user Bearer
  auth and 8 typed tools: `search_restaurants`, `get_menu`, `add_to_cart`,
  `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Genie web agent** — streaming chat (SSE) with visible tool-call trace,
  live cart, Genie Guard safety audit, "Why this dish?" explainability,
  voice ordering, and English/Hindi/Tamil/Telugu/Kannada UI + replies.
- **Product UI** — Chat, Browse, Favourites, Orders and Profile tabs;
  cuisine/veg/price/rating/city filters; full-menu modal with diet/allergen
  badges; localStorage-persisted favourites, order history and profile;
  toasts, skeletons, empty/error states, keyboard shortcuts, accessible
  landmarks/focus; installable PWA (manifest + icons); live `/metrics`
  dashboard.
- **Guardrails in code** — allergen and diet enforcement, signed
  confirmation ids required before ordering, ₹2,000 high-value
  re-confirmation, closed-restaurant refusal, and prompt-injection
  sanitization of restaurant descriptions.
- **Backend hardening** — zod validation for all REST/MCP inputs, typed
  error envelope (`{error:{code,message,request_id,details?}}`), structured
  JSON logging with request ids and secret redaction, in-memory rate limits
  with `X-RateLimit-*` headers, security/cache headers, CORS on `/mcp`,
  `GET /api/health`, `GET /api/metrics`, `GET /api/openapi.json`
  (OpenAPI 3.1 with MCP tools under `x-mcp-tools`), and a repository layer
  (`lib/repo/`) with a documented Postgres swap path.
- **Quality gates** — ESLint, strict TypeScript, Prettier, dataset
  validation, 21 HTTP/MCP integration tests, a 40-intent eval harness
  (39/40 task success, 0 constraint violations), and GitHub Actions CI
  (`.github/workflows/ci.yml`) running lint → typecheck → validate-data →
  build → tests → eval smoke.

### Known limitations
- In-memory/serverless state: no database yet; signed self-contained ids
  keep the order flow working across instances, but accounts and history do
  not persist across cold starts. See `README.md` and `lib/repo/README.md`.
