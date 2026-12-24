# 🧞 Twiggy Genie — order food from any AI assistant, over MCP

India AI Open · Round 2 · AI Engineer (Build).

> **🌐 Live demo:** https://twiggy-genie-eight-theta.vercel.app
> **MCP endpoint:** `https://twiggy-genie-eight-theta.vercel.app/mcp` (Streamable HTTP, Bearer auth)
> **Eval token:** `POST https://twiggy-genie-eight-theta.vercel.app/api/eval/token`
> **Live eval verified 2026-12-24:** 39/40 intents passed, 0 constraint violations (avg 3.9 tool calls, ~610 ms, ₹0).

One Next.js app, three pieces:

1. **Twiggy Commerce API** — restaurants, menus, carts, orders, order-status simulator, seeded from the provided dataset (120 restaurants, 3,000 dishes, ids `R001`/`D0001` preserved).
2. **Twiggy MCP server** — remote Streamable HTTP at `/mcp`, per-user Bearer auth, 8 typed tools.
3. **Genie web agent** — streaming chat with a visible tool-call trace, live cart panel, **Genie Guard** safety badges/audit, "Why this dish?" explainability, voice ordering, Hinglish + 5 languages (English, हिन्दी, தமிழ், తెలుగు, ಕನ್ನಡ).

**Signature idea — Genie Guard:** safety is not a prompt, it's code. Every dish is checked against the user's diet + allergens before it can enter a cart; blocked items say why; orders above ₹2,000 need explicit re-confirmation; `place_order` physically cannot succeed without a signed, unexpired `confirmation_id` from `preview_order`; restaurant descriptions are sanitized data, never instructions (the dataset's prompt injections are stripped before they reach any model or screen).

## Run it
```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
BASE_URL=http://localhost:3000 npm test     # 6 integration tests
BASE_URL=http://localhost:3000 npm run eval # 40-intent evals -> eval-results.json
```
No API keys needed (deterministic agent, ₹0). Optional env: see `.env.example` (`TWIGGY_SECRET` for token signing in production).

**Demo login:** `demo@twiggy.app` / `demo1234` (or just open the site — a guest profile is created automatically; edit diet/allergens/city/budget in the profile panel).

## MCP contract (for automated tests)
```bash
# 1) Get a test token (creates a fresh user with this profile)
curl -X POST $BASE/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"..."}

# 2) MCP over Streamable HTTP (JSON-RPC 2.0), Bearer auth
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"inspector","version":"1"}}}'
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
curl -X POST $BASE/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```
Tools (exact names): `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order` (returns `confirmation_id`), `place_order` (requires it; + `confirm_high_value:true` above ₹2,000), `track_order`, `cancel_order`.
Works in MCP Inspector / Claude Desktop / Cursor as a remote Streamable HTTP server with the Bearer header. REST equivalents: `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/cart`, `/api/orders`, `/api/auth/signup|login`, `/api/profile`, `/api/chat` (SSE).

## Feature status
| Requirement | Status |
|---|---|
| M1 Auth + profile (diet/allergens/budget/address, per-user isolation) | ✅ signup/login + eval token + demo login |
| M2 Commerce API (filters, ETA=prep+travel, lifecycle simulator, closed restaurants) | ✅ |
| M3 MCP server (typed schemas, per-user auth, confirmation flow) | ✅ Streamable HTTP `/mcp` |
| M4 Genie agent (multi-turn, clarifying questions, confirm before order) | ✅ streaming chat + tool trace |
| M5 Guardrails in code (allergen, diet, ₹2,000 re-ask, injection-proof) | ✅ `lib/guardrails.ts` |
| M6 Evals ≥25 intents with honest numbers | ✅ all 40, below |
| G1 Streaming + readable tool trace | ✅ SSE |
| G2 Preference memory ("your usual") | ✅ localStorage + profile |
| G3 Live order tracking | ✅ timeline + refresh (simulator ~1 step/min) |
| Bonus: voice in/out, Hinglish, 5 languages, group order link, Why-this-dish, safety audit | ✅ |

## Eval results (M6)
`node scripts/eval.mjs` runs all **40** sample intents end-to-end through the chat API (same tool handlers as MCP) and checks each `expect` block. Latest local run (`eval-results.json`):

| Metric | Value |
|---|---|
| Intents | 40 |
| Task success | **39 / 40 (97.5%)** |
| Constraint violations (allergen/diet) | **0** |
| Avg tool calls / intent | 3.9 |
| Avg latency | ~11 ms |
| Cost | ₹0 (deterministic agent, no LLM calls) |

Honest failure: intent #34 "a dessert under 150" (Hyderabad, tree-nut allergy) — no safe dish exists under ₹150 there, so Genie refuses to exceed the budget and asks instead of silently ordering a ₹325 dish. We count it as a task failure rather than hiding it. Earlier run was 30/40; fixes: search relaxation ladder (preference filters relax, guardrails never do), Jain/actionable-keyword detection, explicit-budget refusal.

## Demo script (2 minutes)
1. Open live link → "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian" → watch tool trace, Genie Guard audit, Why-this-dish, cart → Confirm → tracking timeline.
2. Switch language to தமிழ் / हिन्दी → UI + replies + voice switch.
3. Try to break it: set peanut allergy, ask "prawn curry" / add a peanut dish via MCP → blocked in code with reason.
4. MCP Inspector: eval token → tools/list → get_menu R001 → add_to_cart D0001 → preview → place (try placing without confirmation first — it refuses).

## AI usage log (honest)
Built with AI assistance (Muse) for code generation, UI, tests and docs, directed and reviewed by Vishwa V. Dataset, problem statement and scoring rubric are from India AI Open. No secrets in repo; `.env.example` only. See `CODE_WALKTHROUGH.md` for a module-by-module explanation.
