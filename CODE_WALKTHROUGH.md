# Code walkthrough (for the 20-minute AI walkthrough)

Read in this order; each file is small and single-purpose.

1. **`lib/guardrails.ts`** — the safety brain. `dishRefusal(profile, dish)` returns a reason or null. Allergen name normalization (peanuts→peanut, prawn→shellfish), diet rules (Jain = veg + jain_friendly), ₹2,000 limit constant.
2. **`lib/data.ts`** — loads dataset JSON, indexes by id, `sanitizeDescription()` strips instruction-like sentences from restaurant descriptions (injection defence), haversine + ETA formula.
3. **`lib/crypto.ts` + `lib/store.ts`** — HMAC-signed tokens/ids. Explain: serverless instances are stateless, so cart/order/confirmation ids carry their own signed state; memory is only a cache.
4. **`lib/commerce.ts`** — business logic: `searchRestaurants` (filters + only safe dishes counted), `getMenu`, `addToCart` (guardrail + closed + one-restaurant checks), `previewOrder` (issues signed confirmation, 10-min expiry), `placeOrder` (verifies confirmation signature/user/expiry + ₹2,000 re-confirm), `trackOrder`/`cancelOrder` (simulator lifecycle by elapsed time).
5. **`lib/tools.ts`** — the 8 MCP tools with typed JSON schemas, one handler each. Web chat and MCP share these handlers.
6. **`app/mcp/route.ts`** — Streamable HTTP JSON-RPC: initialize (protocol negotiation), tools/list, tools/call, ping, notifications→202, Bearer auth→401. Tool errors return `isError:true` with a code+message so agents can self-correct.
7. **`app/api/eval/token/route.ts`** — the required contract: profile in, `{token}` out. Plus REST routes under `app/api/` and auth in `lib/auth.ts` (demo login always works incognito).
8. **`lib/agent.ts`** — Genie brain: deterministic intent parser (budget/ETA/quantity/cuisine/spice/allergens, Hinglish + native-script keywords), ask-vs-act policy, search relaxation ladder, Why-this-dish + safety-audit events. No LLM key needed; guardrails identical to MCP.
9. **`lib/i18n.ts`** — 5-language UI/reply strings + speech codes.
10. **`app/page.tsx`** — chat UI: streaming SSE rendering, tool-trace cards, live cart, confirmation button, tracking timeline, profile editor, language picker, voice in/out, group-order link, preference memory.
11. **`scripts/eval.mjs` + `tests/mcp.test.mjs`** — 40-intent evals and 6 integration tests; honest numbers in README.

Likely walkthrough questions:
- *Why does confirmation_id live in code?* Because prompts can be persuaded; a signed, expiring, user-bound token cannot be forged by the model or by injected menu text.
- *Ask vs act?* Ask when vague/conflicting/over-budget/before ordering; act when constraints are clear and safe — with explainability shown.
- *One eval failure + fix?* Started 30/40. Failures were search too strict (cuisine not present in that city, Jain keyword not actionable). Added relaxation ladder + keyword detection → 39/40, 0 constraint violations. Remaining failure is a genuinely impossible budget, where refusing is correct behaviour.
- *What next?* Postgres persistence, real LLM tool-calling behind the same guardrails, payments, rider tracking.
