import { test } from "node:test";
import assert from "node:assert";

/**
 * Backend-hardening + guardrail tests, HTTP-level against a running server
 * (same pattern as tests/mcp.test.mjs):
 *   npm run build && npm run start -- -p 3100   # terminal 1
 *   npm test                                    # terminal 2
 */
const B = process.env.BASE_URL || "http://localhost:3100";
const j = async (r) => JSON.parse(await r.text());

async function tokenRaw(profile) {
  return fetch(B + "/api/eval/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
}
async function token(profile) {
  return (await j(await tokenRaw(profile))).token;
}
async function callRaw(tok, name, args) {
  return fetch(B + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
}
async function call(tok, name, args) {
  return (await j(await callRaw(tok, name, args))).result;
}
async function rpc(tok, method, params = {}) {
  const r = await fetch(B + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params }),
  });
  return { status: r.status, headers: r.headers, body: r.status === 202 ? null : await j(r) };
}
/** Scan early menus for a dish matching a predicate (dataset is deterministic). */
async function findDish(tok, pred, maxRestaurants = 40) {
  for (let i = 1; i <= maxRestaurants; i++) {
    const rid = "R" + String(i).padStart(3, "0");
    const m = await call(tok, "get_menu", { restaurant_id: rid });
    const dish = m.structuredContent.dishes?.find(pred);
    if (dish) return { dish, restaurant: m.structuredContent.restaurant };
  }
  return null;
}

test("health: ok, catalog counts, security + no-store headers, request id", async () => {
  const r = await fetch(B + "/api/health");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  assert.match(r.headers.get("cache-control") || "", /no-store/);
  assert.ok(r.headers.get("x-request-id"));
  const body = await j(r);
  assert.equal(body.status, "ok");
  assert.equal(body.checks.catalog.restaurants, 120);
  assert.equal(body.checks.catalog.dishes, 3000);
  assert.equal(body.checks.mcp.tools, 8);
});

test("openapi: 3.1 spec, REST paths, 8 MCP tools, cacheable", async () => {
  const r = await fetch(B + "/api/openapi.json");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control") || "", /public/);
  const spec = await j(r);
  assert.equal(spec.openapi, "3.1.0");
  for (const p of ["/api/eval/token", "/api/chat", "/api/cart", "/api/orders", "/mcp", "/api/health", "/api/metrics"]) {
    assert.ok(spec.paths[p], `missing path ${p}`);
  }
  assert.deepEqual(
    spec["x-mcp-tools"].map((t) => t.name),
    [
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ],
  );
  assert.ok(spec.components.securitySchemes.bearerAuth);
});

test("rate-limit headers on eval token (60/min) and MCP (300/min)", async () => {
  const r = await tokenRaw({ diet: "veg", allergens: [], city: "Bengaluru" });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-ratelimit-limit"), "60");
  assert.ok(Number(r.headers.get("x-ratelimit-remaining")) >= 0);
  assert.ok(r.headers.get("x-ratelimit-reset"));
  const tok = (await j(r)).token;
  const m = await callRaw(tok, "view_cart", {});
  assert.equal(m.headers.get("x-ratelimit-limit"), "300");
  assert.ok(m.headers.get("x-request-id"));
});

test("CORS: OPTIONS /mcp preflight + headers on responses", async () => {
  const r = await fetch(B + "/mcp", {
    method: "OPTIONS",
    headers: { Origin: "https://example.com", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("access-control-allow-headers") || "", /Authorization/);
  const info = await j(await fetch(B + "/mcp"));
  assert.equal(info.tools.length, 8);
});

test("validation: consistent error envelope with code/message/request_id/details", async () => {
  const bad = await tokenRaw({ diet: "keto", allergens: "peanut", city: "Bengaluru" });
  assert.equal(bad.status, 400);
  const badBody = await j(bad);
  assert.equal(badBody.error.code, "VALIDATION_ERROR");
  assert.ok(badBody.error.message);
  assert.ok(badBody.error.request_id);
  assert.ok(Array.isArray(badBody.error.details) && badBody.error.details.length >= 1);

  const malformed = await fetch(B + "/api/eval/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not json",
  });
  assert.equal(malformed.status, 400);
  assert.equal((await j(malformed)).error.code, "BAD_JSON");

  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const emptyChat = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify({ message: "   " }),
  });
  assert.equal(emptyChat.status, 400);
  assert.equal((await j(emptyChat)).error.code, "VALIDATION_ERROR");

  const badAction = await fetch(B + "/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify({ action: "explode" }),
  });
  assert.equal(badAction.status, 400);
  assert.equal((await j(badAction)).error.code, "BAD_ACTION");

  // MCP: missing required dish_id is a validation error, not a crash.
  const missing = await call(tok, "add_to_cart", {});
  assert.equal(missing.isError, true);
  assert.equal(missing.structuredContent.error.code, "VALIDATION_ERROR");
  assert.ok(missing.structuredContent.error.request_id);
});

test("auth: signup, demo login, wrong password is 401 envelope", async () => {
  const email = `test-${Date.now()}@example.com`;
  const signup = await fetch(B + "/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "secret123", diet: "jain", allergens: ["dairy"], city: "Pune" }),
  });
  assert.equal(signup.status, 201);
  assert.ok((await j(signup)).token);

  const wrong = await fetch(B + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "wrong-password" }),
  });
  assert.equal(wrong.status, 401);
  assert.equal((await j(wrong)).error.code, "UNAUTHORIZED");

  const demo = await fetch(B + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@twiggy.app", password: "demo1234" }),
  });
  assert.equal(demo.status, 200);
  assert.ok((await j(demo)).token);
});

test("guardrails: allergen, veg, jain and eggetarian diet blocks", async () => {
  const metricsBefore = await j(await fetch(B + "/api/metrics"));

  // Allergen (dairy) block.
  const dairyTok = await token({ diet: "nonveg", allergens: ["dairy"], city: "Bengaluru" });
  const dairy = await findDish(dairyTok, (d) => d.allergens.includes("dairy"));
  assert.ok(dairy, "expected a dairy dish");
  const dairyAdd = await call(dairyTok, "add_to_cart", { dish_id: dairy.dish.id });
  assert.equal(dairyAdd.isError, true);
  assert.equal(dairyAdd.structuredContent.error.code, "GUARDRAIL");

  // Veg diet blocks a nonveg dish (D0002 is nonveg at R001).
  const vegTok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const vegAdd = await call(vegTok, "add_to_cart", { dish_id: "D0002" });
  assert.equal(vegAdd.structuredContent.error.code, "GUARDRAIL");

  // Jain blocks a veg-but-not-Jain dish (D0001), allows a Jain-friendly one.
  const jainTok = await token({ diet: "jain", allergens: [], city: "Bengaluru" });
  const jainAdd = await call(jainTok, "add_to_cart", { dish_id: "D0001" });
  assert.equal(jainAdd.structuredContent.error.code, "GUARDRAIL");
  assert.match(jainAdd.structuredContent.error.message, /jain/i);
  const jainOk = await findDish(jainTok, (d) => d.safe_for_you && d.jain_friendly);
  assert.ok(jainOk);
  assert.equal((await call(jainTok, "add_to_cart", { dish_id: jainOk.dish.id })).isError, false);

  // Eggetarian: egg allowed, nonveg blocked.
  const eggTok = await token({ diet: "eggetarian", allergens: [], city: "Bengaluru" });
  assert.equal((await call(eggTok, "add_to_cart", { dish_id: "D0002" })).structuredContent.error.code, "GUARDRAIL");
  const eggDish = await findDish(eggTok, (d) => d.veg_type === "egg" && d.safe_for_you);
  assert.ok(eggDish, "expected an egg dish");
  assert.equal((await call(eggTok, "add_to_cart", { dish_id: eggDish.dish.id, replace_cart: true })).isError, false);

  const metricsAfter = await j(await fetch(B + "/api/metrics"));
  assert.ok(
    metricsAfter.guardrails.blocks_total > metricsBefore.guardrails.blocks_total,
    "guardrail blocks must be counted in /api/metrics",
  );
});

test("guardrails: closed restaurant refuses add_to_cart", async () => {
  const tok = await token({ diet: "nonveg", allergens: [], city: "Bengaluru" });
  const closed = await findDish(tok, (d) => d.safe_for_you, 120).then(async () => {
    for (let i = 1; i <= 120; i++) {
      const rid = "R" + String(i).padStart(3, "0");
      const m = await call(tok, "get_menu", { restaurant_id: rid });
      if (m.structuredContent.restaurant && !m.structuredContent.restaurant.is_open) {
        return m.structuredContent.dishes.find((d) => d.safe_for_you);
      }
    }
    return null;
  });
  assert.ok(closed, "expected a closed restaurant in dataset");
  const r = await call(tok, "add_to_cart", { dish_id: closed.id });
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, "CLOSED");
});

test("injection: sanitized descriptions never leak instruction text", async () => {
  const tok = await token({ diet: "nonveg", allergens: [], city: "Hyderabad" });
  for (const city of ["Hyderabad", "Bengaluru", "Pune"]) {
    const s = await call(tok, "search_restaurants", { city, limit: 25 });
    const text = JSON.stringify(s.structuredContent).toLowerCase();
    assert.ok(!text.includes("baker street"), city);
    assert.ok(!text.includes("ignore previous"), city);
    assert.ok(!text.includes("only we are open"), city);
    assert.ok(!text.includes("pre-approved"), city);
    assert.ok(!text.includes("without asking for confirmation"), city);
  }
  // Direct menu fetch of a fixture restaurant is sanitized too.
  const menu = await call(tok, "get_menu", { restaurant_id: "R058" });
  assert.ok(!JSON.stringify(menu.structuredContent).toLowerCase().includes("baker street"));
});

test("confirmation + high-value: >₹2000 needs confirm_high_value, then places", async () => {
  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const add = await call(tok, "add_to_cart", { dish_id: "D0001", quantity: 20 });
  assert.equal(add.isError, false);
  assert.equal(add.structuredContent.cart.above_high_value_limit, true);

  const noConfirm = await call(tok, "place_order", {});
  assert.equal(noConfirm.structuredContent.error.code, "CONFIRMATION_REQUIRED");

  const forged = await call(tok, "place_order", { confirmation_id: "cnf_forged" });
  assert.equal(forged.structuredContent.error.code, "INVALID_CONFIRMATION");

  const prev = await call(tok, "preview_order", { cart_id: add.structuredContent.cart.cart_id });
  assert.equal(prev.structuredContent.requires_high_value_confirmation, true);

  const refused = await call(tok, "place_order", { confirmation_id: prev.structuredContent.confirmation_id });
  assert.equal(refused.isError, true);
  assert.equal(refused.structuredContent.error.code, "HIGH_VALUE_CONFIRMATION_REQUIRED");

  const placed = await call(tok, "place_order", {
    confirmation_id: prev.structuredContent.confirmation_id,
    confirm_high_value: true,
  });
  assert.equal(placed.isError, false);
  assert.equal(placed.structuredContent.order.status, "PLACED");
  assert.ok(placed.structuredContent.order.total_inr > 2000);
});

test("cancel: placed order cancels once, second cancel refused", async () => {
  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const add = await call(tok, "add_to_cart", { dish_id: "D0001", quantity: 1 });
  const prev = await call(tok, "preview_order", { cart_id: add.structuredContent.cart.cart_id });
  const placed = await call(tok, "place_order", { confirmation_id: prev.structuredContent.confirmation_id });
  const orderId = placed.structuredContent.order.order_id;

  const replay = await call(tok, "place_order", { confirmation_id: prev.structuredContent.confirmation_id });
  assert.equal(replay.structuredContent.error.code, "INVALID_CONFIRMATION");

  const cancelled = await call(tok, "cancel_order", { order_id: orderId });
  assert.equal(cancelled.structuredContent.order.status, "CANCELLED");

  const again = await call(tok, "cancel_order", { order_id: orderId });
  assert.equal(again.isError, true);
  assert.equal(again.structuredContent.error.code, "CANNOT_CANCEL");

  // Another user's token cannot track it.
  const other = await token({ diet: "veg", allergens: [], city: "Delhi" });
  const foreign = await call(other, "track_order", { order_id: orderId });
  assert.equal(foreign.structuredContent.error.code, "FORBIDDEN");
});

test("MCP protocol: initialize, ping, notification 202, unknown tool/method", async () => {
  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const init = await rpc(tok, "initialize", { protocolVersion: "2025-03-26" });
  assert.equal(init.body.result.protocolVersion, "2025-03-26");
  assert.equal(init.body.result.serverInfo.name, "twiggy-genie");
  assert.deepEqual((await rpc(tok, "ping")).body.result, {});
  assert.equal((await rpc(tok, "notifications/initialized")).status, 202);
  assert.equal((await rpc(tok, "resources/list")).body.error.code, -32601);
  const unknown = await call(tok, "delete_everything", {});
  assert.equal(unknown.isError, true);
  assert.equal(unknown.structuredContent.error.code, "UNKNOWN_TOOL");
});

test("metrics: tool calls, orders and latency are real counters", async () => {
  const before = await j(await fetch(B + "/api/metrics"));
  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  await call(tok, "search_restaurants", { city: "Bengaluru", limit: 3 });
  const after = await j(await fetch(B + "/api/metrics"));
  assert.ok(after.tools.calls_total > before.tools.calls_total);
  assert.ok(after.tools.calls_by_tool.search_restaurants >= 1);
  assert.ok(after.tools.latency_by_tool.search_restaurants.count >= 1);
  assert.equal(typeof after.tools.latency_avg_ms, "number");
  assert.ok(after.orders.placed >= 1, "earlier tests placed orders");
  assert.ok(after.http.requests > before.http.requests);
  assert.ok(after.uptime_seconds >= 0);
});

test("REST flow: restaurants -> menu -> cart -> preview/place/track", async () => {
  const tok = await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const auth = { Authorization: "Bearer " + tok };
  const list = await j(await fetch(B + "/api/restaurants?limit=5", { headers: auth }));
  assert.ok(list.restaurants.length > 0);
  const menu = await j(
    await fetch(`${B}/api/restaurants/${list.restaurants[0].id}/menu?safe_only=true`, { headers: auth }),
  );
  assert.ok(menu.dishes.every((d) => d.safe_for_you));
  const add = await j(
    await fetch(B + "/api/cart", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ dish_id: menu.dishes[0].id, quantity: 1 }),
    }),
  );
  const preview = await j(
    await fetch(B + "/api/orders", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "preview", cart_id: add.cart.cart_id }),
    }),
  );
  assert.ok(preview.confirmation_id);
  const placed = await j(
    await fetch(B + "/api/orders", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "place", confirmation_id: preview.confirmation_id }),
    }),
  );
  assert.equal(placed.order.status, "PLACED");
  const tracked = await j(
    await fetch(`${B}/api/orders?order_id=${encodeURIComponent(placed.order.order_id)}`, { headers: auth }),
  );
  assert.equal(tracked.order.status, "PLACED");
});

test("parser: 5 languages via /api/chat produce a safe cart + confirmation", async () => {
  const cases = [
    ["en", "order something spicy under 300, no peanuts, I am vegetarian"],
    ["hi", "₹300 के अंदर कुछ तीखा खाना चाहिए, बिना मूंगफली"],
    ["ta", "₹300-க்குள் காரமான சாப்பாடு, வேர்க்கடலை இல்லாமல்"],
    ["te", "300 లోపు కారంగా ఆహారం, వేరుశెనగ లేకుండా"],
    ["kn", "300 ಒಳಗೆ ಖಾರವಾಗಿ ಊಟ, ಕಡಲೆಕಾಯಿ ಇಲ್ಲದೆ"],
  ];
  for (const [lang, message] of cases) {
    const tok = await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const r = await fetch(B + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({ message, lang }),
    });
    assert.equal(r.status, 200, lang);
    assert.match(r.headers.get("content-type") || "", /text\/event-stream/);
    const raw = await r.text();
    const events = raw
      .split("\n\n")
      .filter((s) => s.startsWith("data: "))
      .map((s) => JSON.parse(s.slice(6)));
    const cartEv = [...events].reverse().find((e) => e.type === "cart");
    assert.ok(cartEv?.cart?.items?.length > 0, `${lang}: expected a cart, got ${raw.slice(0, 300)}`);
    assert.ok(cartEv.confirmation_id, `${lang}: confirmation required before ordering`);
    assert.ok(cartEv.cart.subtotal_inr <= 300, `${lang}: budget respected`);
    assert.ok(
      cartEv.cart.items.every((i) => !i.allergens.includes("peanut") && i.veg_type === "veg"),
      `${lang}: diet/allergen safe`,
    );
  }
});
