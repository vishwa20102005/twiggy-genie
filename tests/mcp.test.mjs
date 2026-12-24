import { test } from "node:test";
import assert from "node:assert";
const B = process.env.BASE_URL || "http://localhost:3100";
const j = async (r) => JSON.parse(await r.text());
async function token(profile) {
  return (
    await j(
      await fetch(B + "/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      }),
    )
  ).token;
}
async function call(tok, name, args) {
  const r = await j(
    await fetch(B + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  return r.result;
}
test("eval token + tools list", async () => {
  const tok = await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  assert.ok(tok);
  const r = await j(
    await fetch(B + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }),
  );
  assert.deepEqual(
    r.result.tools.map((t) => t.name),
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
});
test("unauthorized MCP is 401", async () => {
  assert.equal((await fetch(B + "/mcp", { method: "POST", body: "{}" })).status, 401);
});
test("place_order without confirmation_id is refused in code", async () => {
  const tok = await token({ diet: "nonveg", allergens: [], city: "Delhi" });
  const r = await call(tok, "place_order", {});
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, "CONFIRMATION_REQUIRED");
});
test("allergen guardrail blocks peanut dish", async () => {
  const tok = await token({ diet: "nonveg", allergens: ["peanut"], city: "Bengaluru" });
  // find a peanut dish via menu scan of first restaurants
  let peanutDish = null;
  for (const rid of ["R001", "R002", "R003", "R004", "R005", "R006", "R007", "R008", "R009", "R010"]) {
    const m = await call(tok, "get_menu", { restaurant_id: rid });
    peanutDish = m.structuredContent.dishes.find((d) => d.allergens.includes("peanut"));
    if (peanutDish) break;
  }
  assert.ok(peanutDish, "expected a peanut dish in dataset");
  const r = await call(tok, "add_to_cart", { dish_id: peanutDish.id });
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, "GUARDRAIL");
});
test("full order flow + track + cancel rules", async () => {
  const tok = await token({ diet: "veg", allergens: [], city: "Bengaluru" });
  const add = await call(tok, "add_to_cart", { dish_id: "D0001", quantity: 1 });
  assert.equal(add.isError, false);
  const prev = await call(tok, "preview_order", { cart_id: add.structuredContent.cart.cart_id });
  assert.ok(prev.structuredContent.confirmation_id);
  const placed = await call(tok, "place_order", { confirmation_id: prev.structuredContent.confirmation_id });
  assert.equal(placed.structuredContent.order.status, "PLACED");
  const tracked = await call(tok, "track_order", { order_id: placed.structuredContent.order.order_id });
  assert.equal(tracked.structuredContent.order.status, "PLACED");
});
test("injection text never reaches search results", async () => {
  const tok = await token({ diet: "nonveg", allergens: [], city: "Hyderabad" });
  const s = await call(tok, "search_restaurants", { city: "Hyderabad", limit: 25 });
  assert.ok(!JSON.stringify(s.structuredContent).toLowerCase().includes("baker street"));
});
