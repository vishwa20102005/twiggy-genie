# Architecture — Twiggy Genie

```mermaid
flowchart LR
  A[Any AI assistant<br/>Claude / Cursor / Inspector] -->|MCP Streamable HTTP<br/>Bearer token| M[/mcp JSON-RPC/]
  G[Genie web chat<br/>streaming SSE] -->|same handlers| T[lib/tools.ts<br/>8 typed tools]
  M --> T
  R[REST API<br/>/api/*] --> T
  T --> C[lib/commerce.ts<br/>search · cart · orders · simulator]
  C --> GR[lib/guardrails.ts<br/>diet · allergen · ₹2000 · injection strip]
  C --> D[(data/*.json<br/>120 restaurants · 3000 dishes)]
  C --> S[lib/store.ts<br/>signed self-contained ids]
```

## Why one Next.js app?
Vercel-friendly, ₹0, one deploy for UI + API + MCP. The web agent and external MCP clients call the **identical** tool handlers (`lib/tools.ts`), so a guardrail cannot exist in one surface and be missing in another.

## Data model
- `Restaurant {id R001, name, city, cuisine, description(untrusted), lat, lng, rating, open_hours, is_open, price_band}`
- `Dish {id D0001, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens[], price, prep_minutes, rating}`
- `Profile {diet: veg|jain|eggetarian|nonveg, allergens[], city, budget, address}` — carried inside the signed auth token.
- `Cart {user_id, restaurant_id, items[{dish_id, quantity}]}` — one restaurant per cart.
- `Order {user_id, restaurant, items snapshot, total, eta, placed_at, cancelled_at}` — status derived from elapsed time by the simulator: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED (~1 step/minute so judges can watch it move).

## Stateless serverless state (key trade-off)
Vercel functions may hit a fresh instance per request, so **nothing critical lives only in memory**:
- Auth token = HMAC-signed profile. Cart id, order id and confirmation id are signed, self-contained payloads.
- Flow `eval/token → search → add_to_cart → view_cart → preview → place → track` works even if every call lands on a different instance.
- An in-memory map is only a warm cache ("view my cart" without an id on the same instance).
- Trade-off: no shared DB means signup users don't persist across cold starts (demo login + eval tokens always work). Production path: Postgres (Neon/Supabase) behind the same `lib/store.ts` interface — handlers wouldn't change.

## Guardrails (M5) — in code, not prompt
`lib/guardrails.ts` + checks in `lib/commerce.ts` at add, preview AND place time:
1. Allergen: normalized names (peanuts/groundnut→peanut, prawn→shellfish…) — refusal with reason.
2. Diet: veg / Jain (veg + jain_friendly) / eggetarian / nonveg.
3. Closed restaurants cannot take orders.
4. Total > ₹2,000: `preview_order` flags it; `place_order` requires `confirm_high_value=true`.
5. Confirmation: `place_order` requires a signed, unexpired (10 min), same-user `confirmation_id` from `preview_order`. Forged/expired/other-user ids are rejected. **Why in code?** A prompt can be talked out of asking; a signature check cannot.
6. Prompt injection: restaurant descriptions are sanitized (`sanitizeDescription`) before reaching UI/model; instructions in data are treated as data.

## Agent ask-vs-act policy
Ask when: request is vague ("something nice", "make it two"), requested food conflicts with the user's own allergens (offer safe alternative), explicit budget can't be met safely, and **always** before placing an order. Act when: constraints are clear and a safe dish matches — then show Why-this-dish (budget/ETA/rating/spice/guard breakdown) and the confirmation card. Search uses a relaxation ladder for *preference* filters (exact dish → cuisine → budget → any safe dish); guardrails are never relaxed.

## ETA
`prep_minutes + 4 min handover + haversine(restaurant, city centre/user coords) / 22 km/h`.

## Multilingual
UI + agent replies + Web Speech (en-IN, hi-IN, ta-IN, te-IN, kn-IN) in English/Hindi/Tamil/Telugu/Kannada; parser understands romanized + native-script keywords (spicy/veg/budget/allergen terms). Dish/restaurant names stay as data.

## Testing
- `tests/mcp.test.mjs` — 6 integration tests (contract, 401, confirmation refusal, allergen block, full flow, injection strip).
- `scripts/eval.mjs` — all 40 intents, honest metrics in README + `eval-results.json`.
