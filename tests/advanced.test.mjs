import { test } from "node:test";
import assert from "node:assert";
const B = process.env.BASE_URL || "http://localhost:3100";
const j = async (r) => JSON.parse(await r.text());
async function token(p = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }) {
  return (
    await j(
      await fetch(B + "/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      }),
    )
  ).token;
}
const auth = (t) => ({ "Content-Type": "application/json", Authorization: "Bearer " + t });

test("chat trace: single event per tool id, human summary, no signed tokens", async () => {
  const t = await token();
  const res = await fetch(B + "/api/chat", {
    method: "POST",
    headers: auth(t),
    body: JSON.stringify({ message: "Dessert under ₹150", lang: "en" }),
  });
  const text = await res.text();
  const events = text
    .split("\n\n")
    .filter((x) => x.startsWith("data: "))
    .map((x) => JSON.parse(x.slice(6)));
  const tools = events.filter((e) => e.type === "tool");
  assert.ok(tools.length >= 4);
  const byId = {};
  for (const e of tools) {
    byId[e.id] = byId[e.id] || [];
    byId[e.id].push(e.status);
  }
  for (const [id, st] of Object.entries(byId)) assert.deepEqual(st, ["running", "done"], id);
  assert.ok(!JSON.stringify(tools).includes("cart_ey"), "signed cart token must not appear in trace args");
  assert.ok(tools.some((e) => /Searched dessert in Bengaluru under ₹150/.test(e.summary || "")));
  assert.ok(tools.every((e) => e.summary && !e.summary.includes("{")));
});

test("coupon validated server-side + quantity update + recommendations", async () => {
  const t = await token({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 1000 });
  const reco = await j(await fetch(B + "/api/recommendations", { headers: auth(t) }));
  assert.ok(reco.dishes.length > 0);
  const add = await j(
    await fetch(B + "/api/cart", {
      method: "POST",
      headers: auth(t),
      body: JSON.stringify({ dish_id: "D0001", quantity: 2 }),
    }),
  );
  const pv = await fetch(B + "/api/orders", {
    method: "POST",
    headers: auth(t),
    body: JSON.stringify({ action: "preview", cart_id: add.cart.cart_id, coupon_code: "GENIE10" }),
  });
  const pvd = await j(pv);
  if (add.cart.subtotal_inr >= 199) {
    assert.equal(pvd.cart.coupon.applied, true);
    assert.ok(pvd.cart.discount_inr > 0);
  }
  const bad = await fetch(B + "/api/orders", {
    method: "POST",
    headers: auth(t),
    body: JSON.stringify({ action: "preview", cart_id: add.cart.cart_id, coupon_code: "HACK99" }),
  });
  assert.equal(bad.ok, false);
  const upd = await j(
    await fetch(B + "/api/cart", {
      method: "PATCH",
      headers: auth(t),
      body: JSON.stringify({ cart_id: add.cart.cart_id, dish_id: "D0001", quantity: 1 }),
    }),
  );
  assert.equal(upd.cart.items[0].quantity, 1);
});

test("over-budget: closest safe alternative offered, nothing carted, explicit confirm works", async () => {
  // Eval intent #34: veg + tree-nut allergy, Hyderabad, "a dessert under 150".
  const t = await token({ diet: "veg", allergens: ["tree_nut"], city: "Hyderabad" });
  const chat = async (message) => {
    const res = await fetch(B + "/api/chat", {
      method: "POST",
      headers: auth(t),
      body: JSON.stringify({ message, lang: "en" }),
    });
    const text = await res.text();
    return text
      .split("\n\n")
      .filter((x) => x.startsWith("data: "))
      .map((x) => JSON.parse(x.slice(6)));
  };
  const events = await chat("a dessert under 150");
  const alt = events.find((e) => e.type === "alternative");
  assert.ok(alt, "closest safe alternative must be offered instead of a dead end");
  assert.equal(alt.budget_inr, 150);
  assert.ok(alt.total_inr > 150 && alt.over_by_inr === alt.total_inr - 150);
  assert.ok(
    !events.some((e) => e.type === "cart" && e.cart?.items?.length),
    "nothing may be added to a cart before the user confirms the higher amount",
  );
  const texts = events
    .filter((e) => e.type === "text")
    .map((e) => e.text)
    .join(" ");
  assert.match(texts, /Closest safe option/);
  assert.match(texts, /won't exceed your budget without asking/);
  const chips = events.find((e) => e.type === "suggestions")?.items || [];
  const confirmChip = chips.find((c) => c.includes(`under ₹${alt.total_inr}`));
  assert.ok(confirmChip, "a one-tap explicit-confirmation chip with the exact amount");
  // Tapping the chip is the explicit confirmation: now a safe cart appears
  // within the newly confirmed amount, still tree-nut free.
  const confirmed = await chat(confirmChip);
  const cart = [...confirmed].reverse().find((e) => e.type === "cart")?.cart;
  assert.ok(cart?.items?.length, "confirmed alternative reaches a cart preview");
  assert.ok(cart.subtotal_inr <= alt.total_inr);
  assert.ok(cart.items.every((i) => !i.allergens.includes("tree_nut")));
});
