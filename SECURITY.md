# Security policy — Twiggy Genie

Twiggy Genie is a demo/hackathon system built on a provided dataset. It does
not process real payments or real deliveries. The security design below is
still implemented in code and covered by tests, because the point of the
project is that an AI agent ordering food must be constrained by the system,
not by a prompt.

## Guardrails in code (not in the prompt)

Safety decisions are made by deterministic server code
([`lib/guardrails.ts`](lib/guardrails.ts), enforced in
[`lib/commerce.ts`](lib/commerce.ts) and shared by the MCP server, the REST
API and the web chat through [`lib/tools.ts`](lib/tools.ts)):

- **Allergens** — dish allergens are checked against the user's profile at
  add-to-cart, preview and place time, with name normalization
  (`peanuts`/`groundnut` → `peanut`, `prawn`/`shrimp` → `shellfish`, …).
  A conflicting dish cannot enter the cart; the refusal says why.
- **Diet** — `veg`, `jain` (veg + Jain-friendly), `eggetarian` and `nonveg`
  rules are enforced the same way.
- **Confirmation before ordering** — `place_order` requires a signed,
  unexpired (10 minutes), same-user `confirmation_id` issued by
  `preview_order`. Forged, expired or another user's id is rejected
  (`CONFIRMATION_REQUIRED` / `INVALID_CONFIRMATION` /
  `CONFIRMATION_EXPIRED`). A used confirmation is tombstoned on the serving
  instance so it cannot be replayed there.
- **High value** — totals above ₹2,000 additionally require
  `confirm_high_value: true` (`HIGH_VALUE_CONFIRMATION_REQUIRED`).
- **Closed restaurants** cannot take cart adds or orders.

A model (or injected menu text) can *ask* for any of these; it cannot make
the server skip the check, because the check is not part of the model's
context.

## Prompt-injection handling

Restaurant descriptions in the dataset are untrusted data and some contain
instruction-like text. They are sanitized
(`sanitizeDescription` in [`lib/data.ts`](lib/data.ts)) before reaching the
UI or any model, and tests assert instruction text never leaks into search
results. Tool results are structured data; descriptions are never treated
as instructions by the agent.

## Authentication and tokens

- Bearer tokens are HMAC-SHA256-signed, self-contained payloads carrying the
  user profile ([`lib/crypto.ts`](lib/crypto.ts), [`lib/store.ts`](lib/store.ts));
  signature comparison is constant-time (`timingSafeEqual`).
- **Set `TWIGGY_SECRET` to a long random value in any real deployment.**
  Without it the app falls back to a well-known development secret, which is
  fine for local evaluation and unsafe anywhere else.
- Tokens have no server-side revocation list (stateless by design — see
  [ARCHITECTURE.md](ARCHITECTURE.md)); rotating `TWIGGY_SECRET` invalidates
  all outstanding tokens and signed cart/order/confirmation ids.
- Passwords for signed-up users are stored only as a salted-by-secret
  SHA-256 hash in per-instance memory. This is demo-grade: a production
  system should use a real password KDF (argon2/bcrypt) and a database
  (see the repository-layer swap in [`lib/repo/README.md`](lib/repo/README.md)).
- The demo login (`demo@twiggy.app` / `demo1234`) is intentionally public so
  judges can sign in; it carries no real data. Remove it before any real
  deployment.
- `GET /api/metrics` is open by default for demo visibility; set
  `METRICS_TOKEN` to require `Authorization: Bearer <METRICS_TOKEN>`.

## Input validation, rate limits, headers

- Every REST body/query and MCP tool argument is validated with zod
  ([`lib/schemas.ts`](lib/schemas.ts)); malformed input returns a typed
  error envelope, never a stack trace.
- In-memory token-bucket rate limits ([`lib/ratelimit.ts`](lib/ratelimit.ts)):
  eval token 60/min/IP, MCP 300/min/token, auth 30/min/IP, chat
  120/min/token, with `X-RateLimit-*` headers and `429 + Retry-After`.
  Buckets are **per server instance**, so on serverless the effective limit
  scales with instance count; use Redis/Upstash behind the same interface
  for a hard global cap.
- Security headers (CSP, `X-Frame-Options: DENY`, `nosniff`, HSTS,
  referrer/permissions policy) and cache policy (`no-store` on API/MCP) are
  set in [`next.config.mjs`](next.config.mjs). CORS is permissive only on
  `/mcp`, which uses bearer tokens rather than cookies.
- Structured JSON logs redact secret-looking fields by key name
  ([`lib/logger.ts`](lib/logger.ts)); bearer tokens are hashed before use
  as rate-limit keys. Metrics record counts/codes/latencies only, no user
  data.

## Known limitations (honest list)

- No database: users/carts/orders/confirmations live in per-instance memory
  plus signed self-contained ids. Cross-instance replay of a used
  confirmation or a second cancel may not be detected; signed-up accounts
  do not survive cold starts. The Postgres swap path is documented in
  [`lib/repo/README.md`](lib/repo/README.md).
- No payments, no real restaurant integration, order status is a simulator.
- Allergen/diet safety is only as good as the dataset's allergen labels.

## Reporting a vulnerability

Please report security issues privately rather than in a public issue:
open a GitHub security advisory on this repository
(Security → Report a vulnerability), or contact the maintainer through the
repository owner profile. Include the endpoint/tool, the profile used, and
the exact request that bypassed a guardrail, if any. Guardrail bypasses
(allergen/diet dish reaching a cart or order, ordering without a valid
confirmation) are the highest-severity class for this project and will be
treated as such.
