import { test } from "node:test";
import assert from "node:assert";
const B = process.env.BASE_URL || "http://localhost:3100";
const j = async (r) => JSON.parse(await r.text());
async function token(p={diet:"veg",allergens:["peanut"],city:"Bengaluru",budget:500}){
  return (await j(await fetch(B+"/api/eval/token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)}))).token;
}
const auth=(t)=>({"Content-Type":"application/json",Authorization:"Bearer "+t});

test("chat trace: single event per tool id, human summary, no signed tokens", async () => {
  const t = await token();
  const res = await fetch(B+"/api/chat",{method:"POST",headers:auth(t),body:JSON.stringify({message:"Dessert under ₹150",lang:"en"})});
  const text = await res.text();
  const events = text.split("\n\n").filter(x=>x.startsWith("data: ")).map(x=>JSON.parse(x.slice(6)));
  const tools = events.filter(e=>e.type==="tool");
  assert.ok(tools.length >= 4);
  const byId = {};
  for (const e of tools) { byId[e.id] = byId[e.id] || []; byId[e.id].push(e.status); }
  for (const [id, st] of Object.entries(byId)) assert.deepEqual(st, ["running","done"], id);
  assert.ok(!JSON.stringify(tools).includes("cart_ey"), "signed cart token must not appear in trace args");
  assert.ok(tools.some(e=>/Searched dessert in Bengaluru under ₹150/.test(e.summary||"")));
  assert.ok(tools.every(e=>e.summary && !e.summary.includes("{")));
});

test("coupon validated server-side + quantity update + recommendations", async () => {
  const t = await token({diet:"nonveg",allergens:[],city:"Bengaluru",budget:1000});
  const reco = await j(await fetch(B+"/api/recommendations",{headers:auth(t)}));
  assert.ok(reco.dishes.length > 0);
  const add = await j(await fetch(B+"/api/cart",{method:"POST",headers:auth(t),body:JSON.stringify({dish_id:"D0001",quantity:2})}));
  const pv = await fetch(B+"/api/orders",{method:"POST",headers:auth(t),body:JSON.stringify({action:"preview",cart_id:add.cart.cart_id,coupon_code:"GENIE10"})});
  const pvd = await j(pv);
  if (add.cart.subtotal_inr >= 199) { assert.equal(pvd.cart.coupon.applied, true); assert.ok(pvd.cart.discount_inr > 0); }
  const bad = await fetch(B+"/api/orders",{method:"POST",headers:auth(t),body:JSON.stringify({action:"preview",cart_id:add.cart.cart_id,coupon_code:"HACK99"})});
  assert.equal(bad.ok, false);
  const upd = await j(await fetch(B+"/api/cart",{method:"PATCH",headers:auth(t),body:JSON.stringify({cart_id:add.cart.cart_id,dish_id:"D0001",quantity:1})}));
  assert.equal(upd.cart.items[0].quantity, 1);
});
