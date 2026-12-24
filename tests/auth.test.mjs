import { test } from "node:test";
import assert from "node:assert";
const B = process.env.BASE_URL || "http://localhost:3100";
const post = (path, body) => fetch(B + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("login page loads", async () => {
  const r = await fetch(B + "/login");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Twiggy/);
});
test("demo login works, wrong password rejected", async () => {
  const ok = await post("/api/auth/login", { email: "demo@twiggy.app", password: "demo1234" });
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).token);
  const bad = await post("/api/auth/login", { email: "demo@twiggy.app", password: "wrong-pass" });
  assert.equal(bad.status, 401);
});
test("signup then login with scrypt-hashed password; duplicate rejected", async () => {
  const email = `user${Date.now()}@example.com`;
  const su = await post("/api/auth/signup", { name: "Test User", email, password: "secret123", diet: "jain", allergens: ["dairy"], city: "Chennai", budget: 400 });
  assert.equal(su.status, 201);
  const data = await su.json();
  assert.equal(data.profile.diet, "jain");
  assert.ok(!JSON.stringify(data).includes("secret123"));
  const li = await post("/api/auth/login", { email, password: "secret123" });
  assert.equal(li.status, 200);
  const dup = await post("/api/auth/signup", { name: "T", email, password: "secret123" });
  assert.equal(dup.ok, false);
});
