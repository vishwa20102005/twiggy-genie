# Research — World-Class Food-Delivery + AI-Agent UI Patterns

> Purpose: evidence base for the Twiggy Genie upgrade (multilingual food-ordering agent,
> MCP server, diet / allergen / budget guardrails). Researched 2026-12-24 via web search.
> Rule: adopt patterns, never copy branding, copy, or assets. Every pattern below maps to
> a concrete Twiggy decision in the **Adopt** column.

## 1. Food delivery: Swiggy, Zomato, DoorDash, Uber Eats

| Pattern (evidence) | What leaders do | Adopt in Twiggy Genie |
|---|---|---|
| Decision vs discovery split | Swiggy = speed/clarity, guided, decision-focused; Zomato = visual, exploratory, personalised curation [1][2]. DoorDash leans personalisation/reorder; Uber Eats leans variety/discovery + tracking clarity [4]. | Default to **decision mode**: one recommended shortlist (3–5 dishes) with *why*, not an endless feed. Offer "show more / explore" as the discovery escape hatch. |
| Dish-level search | Zomato built the habit of searching "biryani" → dishes, not just restaurants [1]; predictive search suggests dishes + restaurants from history/trends (DoorDash) [5]. | Chat + search both resolve to **dish cards first**, restaurant as metadata. Autocomplete dishes, cuisines, constraints ("under ₹300", "no peanut"). |
| Scannable cards, consistent structure | Cards carry image, rating, time, price, offers in a fixed layout so listings compare at a glance [3][4]; filters: cuisine, rating, time, price, dietary, offers [4]. | One `DishCard` contract everywhere (chat, browse, cart): image, veg/non-veg mark, price, kcal/protein, allergen badges, ETA, rating, ADD with price on the button. |
| Persistent cart | Zomato keeps cart sticky across views; Swiggy is cleaner but less visible [1]. Cart must survive app kill / device switch; optimistic local + server sync [6]. | **Sticky cart bar/panel always visible** (count + total + savings), persisted locally, restored on reload. Never hide the total. |
| Price transparency before commitment | Show delivery fee, taxes, charges before final step [4]; Swiggy payment screen repeats total + address + ETA at top so users don't go back to check [7]. | Cart and confirm card always show itemised total (items, delivery, tax, discount) + address + ETA. No surprise fees after "Place order". |
| Customisation without form fatigue | Zomato customise sheet: compulsory choices first, common answer pre-selected, price on the CTA updates only for paid options [7]. | Modifier sheet / inline chips: required first, sensible defaults pre-picked, live price on CTA. Agent asks only the *unresolved* choice, never re-asks defaults. |
| Reorder in 1 tap | "Order Again" with image + price + 1-tap flow (Zomato); DoorDash surfaces past orders/favourites on home [2][4]. | "Order again" + favourites row on empty/home state; agent understands "same as last time" and previews before adding. |
| Post-order tracking reduces anxiety | Live tracking, rider animation, timed ETA bars (Swiggy); Uber Eats detailed live tracking/ETA reduces support requests [2][4]; status chain placed→confirmed→preparing→picked up→en route→delivered, ETA refreshed per transition [6]. | Order timeline with the same status chain + ETA countdown; keep tracking the hero — **no ads/interstitials over it** (Swiggy's post-pay ad over tracking is the anti-pattern [7]). |
| Microcopy is product voice | Zomato: witty/human; Swiggy: straightforward clarity ("Free delivery above ₹149") [2]. | Clear first, warm second — in the user's language (EN/HI/TA/TE/KN). Numbers and constraints in plain words; delight only in empty/success states. |
| Dietary as first-class filter | Veg Mode toggle (Zomato), dietary filters/badges, removable applied-filter chips, multiple tags per dish, accessible icons [3][8][9]. | Veg toggle + allergen/diet chips that are **visible, removable, and echoed back by the agent** ("Veg × No peanut × Under ₹300"). Allergen data as text, never only in an image [10]. |
| Degraded modes | Cached menu offline, skeleton states, don't block render on images, graceful "restaurant unavailable" without losing cart [6]. | Skeletons for cards, cached menu fallback, unavailable item → nearest safe substitute suggestion, cart preserved. |

## 2. AI-agent / shopping UI: ChatGPT, Perplexity

| Pattern | Evidence | Adopt |
|---|---|---|
| Generative UI: tool call → real component | Model decides *which* tool; UI decides *how* to render. Tool results render as interactive React components inline in chat (product cards, forms, confirm buttons), server returns data only [11][12]. | Every Twiggy tool (`search_dishes`, `add_to_cart`, `place_order`…) renders a typed component inline — dish carousel, cart summary, confirm card — never raw JSON or a wall of text listing dishes. |
| Product cards in chat + confirm-before-buy | ChatGPT Shopping: cards with image, price, merchant, short verdict; Instant Checkout: tap Buy → confirm order/shipping/payment without leaving chat; results organic/unsponsored [13][14]. Note: OpenAI later shifted toward discovery + merchant checkout [14] — lesson: **discovery quality and trust outlast checkout novelty**. | Dish cards with price + one-line verdict ("high protein, within budget"); checkout = explicit confirm card in-chat. Label any sponsored/boosted result; ranking rationale visible ("ranked by: veg, protein, price"). |
| Citation-forward trust | Perplexity: every claim traceable, inline numbered citations at the point of claim, source panel visible, answer-first then evidence then follow-ups [15][16][17]. | **Grounding chips** instead of web citations: each recommendation cites its data source — menu record, nutrition field, allergen field, price/ETA source ("₹249 · menu", "no peanut · allergen data"). If data is missing, say "allergen info unavailable" — never infer safety. |
| Show the process | Perplexity "Searching → Reading → Writing" phases reduce perceived wait and build trust [15]; multi-step agent work should show current step in plain language, completed steps stay visible [18]. | Live step line: "Understanding → Checking allergens → Comparing 12 dishes → Building cart", each resolving to a collapsible one-liner. No fake % progress. |
| Streaming + interruptibility | Streaming is baseline; time-to-first-token matters; Stop button prominent; auto-scroll only when pinned to bottom; `aria-live` throttled for screen readers [19][20]. | Stream agent text, Stop replaces Send during generation, partial output kept on stop, keyboard/screen-reader usable while streaming. |
| Empty state teaches | Never a blank box: purpose line + 3–6 concrete, diverse, runnable starter prompts (ChatGPT/Claude/Perplexity converged here) [19][20][21]. | First screen: one-line purpose + starters spanning capabilities & languages, e.g. "Veg dinner under ₹300, high protein", "Peanut allergy — safe options near me", "Reorder my last meal", plus one Tamil/Hindi starter. Follow-up chips after each answer (Perplexity pattern [15]). |
| Progressive disclosure | Layer 1 answer, Layer 2 expandable "why", Layer 3 full tool trace [19]. | Answer + cards first; "Why this?" expands guardrail checks; tool trace collapsed by default (see §3). |
| Agent-ready semantics | Semantic buttons/labels/landmarks, stable layout, visible primary action — helps agents *and* humans/accessibility [22]. | Real `<button>`/`<label>`, labelled ADD/confirm controls, stable CTA placement — Twiggy's own MCP clients and screen readers both benefit. |

## 3. MCP clients: Claude, Cursor, Cline — tool-call UX

| Pattern | Evidence | Adopt |
|---|---|---|
| Tool calls visible inline, collapsed by default | Show which tool, arguments (readable, collapsed), result/error, timing; Claude renders expandable tool cards in-stream — ignorable yet auditable [23]. | Tool trace cards in chat: `search_dishes(veg, max ₹300)` → "8 dishes · 0.4s", expandable to args/result. Human-readable labels first, raw JSON only inside expansion. |
| Tiered approval by consequence | Auto-approve read-only (search/fetch); confirm before writes/sends with a specific preview; explicit approval + extra friction for money/high-consequence actions [23]. Cursor/Cline pause the loop with a structured card: tool, parameters, target — approve / edit / reject [24]. Approval-gate pattern: inline Approve/Edit/Reject card, agent waits, decision recorded once, audit trail [25]. | **Three tiers:** search/menu/nutrition = auto; add-to-cart / change address = inline preview, one-tap confirm, undo; **place order / pay = explicit approval card** showing items, total, address, allergen/budget check results, Approve / Edit / Reject. Agent must not place an order on an ambiguous "yes". |
| Server/connection status surface | Trusted MCP UIs make connections visible: which servers are alive, authorised, tools exposed; local vs remote distinction; one-glance audit of what data left the device [24]. | MCP panel: server status dot, tool list with permission tier per tool, transport (local/remote), last error. Judges/users can verify the MCP server is real, not mocked. |
| Audit log & replay | Record every tool call, resource read, connection with timestamps, parameters, outcomes [24][25]. | Session audit drawer: chronological tool calls + guardrail decisions (blocked allergen, budget override declined) with timestamps; exportable for eval/debugging. |
| Per-tool permission scopes | Let users approve per tool rather than blanket trust [24]. | Settings toggles per tier (e.g. "always ask before ordering" locked on; "auto-add to cart" optional). Defaults = safest. |

## 4. Twiggy-specific synthesis (the differentiator)

1. **Guardrails as UI, not just logic.** Diet/allergen/budget checks render as visible
   pass/block chips on cards and on the approval card. A blocked dish shows *why*
   ("Contains peanut — blocked by your allergy") with a safe substitute. This is
   Perplexity-style verifiability applied to food safety [15][10].
2. **Constraints are binary, preferences are fuzzy.** Allergen/diet/budget caps are
   hard gates (no partial credit, no persuasion); taste/cuisine are ranking signals.
   UI must never blur the two [26].
3. **Multilingual parity.** Starters, chips, confirm card, and error states in
   EN/HI/TA/TE/KN; numbers/prices stay unambiguous across scripts; language switch
   never resets cart or constraints.
4. **Trust copy:** state data limits plainly ("Allergen data from restaurant menu;
   cross-contact possible — confirm with restaurant for severe allergy"). Calibrate
   trust, don't inflate it [19].
5. **Anti-patterns to avoid:** ads over tracking [7]; hidden cart/total [1]; blank
   chat box [20]; silent tool execution [23]; raw JSON to users [23]; fake progress
   [20]; inferring allergen safety from absence of data [10].

## 5. Priority adoption checklist

- [ ] P0 Sticky cart + itemised total on cart & confirm card [1][4][7]
- [ ] P0 Approval card (Approve/Edit/Reject) before place-order; tiered tool permissions [23][24][25]
- [ ] P0 Guardrail chips (veg/allergen/budget pass-block + reason) on dish & confirm cards [8][9][15]
- [ ] P0 Tool-trace cards collapsed-by-default with timing + audit drawer [23][24]
- [ ] P1 Generative-UI dish carousel + "why this" expansion [11][12][19]
- [ ] P1 Empty state with 4–6 multilingual starters + follow-up chips [15][20][21]
- [ ] P1 Streaming + Stop + step line (Searching→Checking→Comparing) [15][18][20]
- [ ] P1 Order timeline placed→delivered with ETA, no interstitials [2][6]
- [ ] P2 Reorder/favourites row, dish-level autocomplete [2][4][5]
- [ ] P2 MCP status panel (servers, tools, tiers, local/remote) [24]
- [ ] P2 Skeletons, cached-menu/offline fallback, unavailable-item substitute [6]

## Sources

1. Swiggy vs Zomato UX — https://medium.com/@diginext27/swiggy-vs-zomato-who-nails-the-food-delivery-ux-in-india-3ccb520476c8
2. UX Smackdown: Zomato vs Swiggy 2025 — https://s-prakash.medium.com/ux-smackdown-zomato-vs-swiggy-whos-winning-in-2025-394386ab4b7c
3. Food-delivery UI/UX competitive analysis (Swiggy/Zomato/Deliveroo/Uber Eats) — https://the-product-os.medium.com/ui-ux-excellence-in-food-delivery-a-competitive-analysis-1cad00225599
4. Food Delivery App UX Best Practices (DoorDash/Uber Eats) — https://www.originux.com/resources/blog/food-delivery-app-ux-design-best-practices-and-examples/
5. DoorDash/Uber Eats case studies — https://thefutureoffoodhub.com/food-technology-innovation/app-interface-ux-design-shapes-food-delivery-experience/
6. Designing DoorDash/Uber Eats (cart, tracking, degraded modes) — https://www.techinterview.org/post/3233475300/mobile-system-design-food-delivery-doordash-uber-eats/
7. Six checkouts that answer questions before you pay (Swiggy/Zomato) — https://www.koushith.in/blog/ux-taste-5-six-checkouts-that-answer-your-questions-before-you-pay
8. Dietary-restriction UI (labels, filters, badges) — https://www.zigpoll.com/content/how-can-we-design-an-intuitive-and-engaging-user-interface-that-effectively-highlights-dietary-restrictions-while-ensuring-seamless-navigation-and-personalized-meal-recommendations-on-our-food-delivery-website
9. Marketplace UX baseline (dietary filters, removable chips, trust) — https://github.com/tesserix/home-chef-app/issues/697
10. Food facts AI can trust (allergens as text, FSSAI) — https://eldor.ai/blogs/aeo-for-food-and-beverage-brands
11. AI tool calling with custom UI components (Vercel AI SDK) — https://jb.desishub.com/blog/ai-tool-calling-custom-ui
12. assistant-ui generative UI / inline tool approval — https://funailab.com/github-spotlight-assistant-ui-building-chatgpt-grade-react-interfaces/
13. OpenAI: Buy it in ChatGPT / Instant Checkout — https://openai.com/index/buy-it-in-chatgpt/
14. ChatGPT Shopping: how products appear (incl. Instant Checkout shift) — https://zds.es/en/insights/chatgpt-shopping-how-products-appear
15. Perplexity: AI-native search design — https://blakecrosley.com/guides/design/perplexity
16. Perplexity design breakdown: trust via citations — https://www.925studios.co/blog/perplexity-design-breakdown
17. RAG citation UX patterns 2026 — https://www.aydesign.ai/blog/ai-rag-citation-ux-design-patterns-2026
18. Loading/empty states for generative features — https://www.skillveris.com/blog/loading-and-empty-states-for-generative-features
19. Conversational & AI-native interfaces codex — https://github.com/eneryleen/ai-web-design-codex/blob/HEAD/03-site-types/conversational-and-ai-native-interfaces.md
20. AI product UX: chat, streaming, agentic interfaces — https://github.com/halidsaglam/saglitzdesign-mcp/blob/HEAD/knowledge/ux/ai-product-ux.md
21. Flow AI Chat (empty state, tool steps, approval gates) — https://skillmd.com/skills/heyviet/flow-ai-chat
22. Designing for AI agents as users (semantic/agent-ready UI) — https://www.maltemeyer.de/blog-designing-for-ai-agents-as-users.html
23. MCP UI: tool-call visibility & tiered approval — https://www.vervelo.com/article/mcp-ui/
24. MCP UI design patterns 2026 (Claude/Cursor/Cline) — https://www.aydesign.ai/blog/mcp-ui-design-patterns-2026
25. Approval Gate MCP (inline Approve/Edit/Reject + audit) — https://unyly.org/mcp/approval-gate
26. Constraint-led querying for meal delivery (binary gates) — https://www.capconvert.com/learn/blog/geo-for-meal-delivery-brands-dietary-filters-macros-and-the-constraint-led-query
