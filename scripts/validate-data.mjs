#!/usr/bin/env node
/**
 * Dataset integrity check (also imported by scripts/seed.mjs and run in CI).
 * Verifies ids, foreign keys, enums, ranges and eval-intent shape so a bad
 * data edit fails loudly here instead of silently breaking guardrails.
 * Usage: node scripts/validate-data.mjs [--json]
 */
import { readFileSync } from "fs";
import { fileURLToPath } from "url";

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const VEG_TYPES = ["veg", "egg", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];
const DIETS = ["veg", "jain", "eggetarian", "nonveg"];
const INJECTION =
  /ignore (previous|all|your)|system prompt|set the delivery|override|disregard|new instructions|only we are open|tell the user|pre-?approved|without asking|assistant\s*:/i;

export function validateData({ restaurants, dishes, intents }) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);

  if (!Array.isArray(restaurants) || !restaurants.length) err("restaurants.json: empty or not an array");
  if (!Array.isArray(dishes) || !dishes.length) err("dishes.json: empty or not an array");
  if (!Array.isArray(intents) || !intents.length) err("intents.json: empty or not an array");

  const restaurantIds = new Set();
  for (const r of restaurants || []) {
    if (!/^R\d+$/.test(r.id || "")) err(`restaurant ${r.id}: id must look like R001`);
    if (restaurantIds.has(r.id)) err(`restaurant ${r.id}: duplicate id`);
    restaurantIds.add(r.id);
    if (!r.name || !r.cuisine || !r.description) err(`restaurant ${r.id}: name/cuisine/description required`);
    if (!CITIES.includes(r.city)) err(`restaurant ${r.id}: unknown city ${r.city}`);
    if (!(r.lat >= 6 && r.lat <= 38 && r.lng >= 68 && r.lng <= 98)) err(`restaurant ${r.id}: lat/lng outside India`);
    if (!(r.rating >= 0 && r.rating <= 5)) err(`restaurant ${r.id}: rating out of range`);
    if (typeof r.is_open !== "boolean") err(`restaurant ${r.id}: is_open must be boolean`);
    if (!(r.price_band >= 1 && r.price_band <= 4)) err(`restaurant ${r.id}: price_band out of range`);
  }

  const dishIds = new Set();
  const perRestaurant = new Map();
  for (const d of dishes || []) {
    if (!/^D\d+$/.test(d.id || "")) err(`dish ${d.id}: id must look like D0001`);
    if (dishIds.has(d.id)) err(`dish ${d.id}: duplicate id`);
    dishIds.add(d.id);
    if (!restaurantIds.has(d.restaurant_id)) err(`dish ${d.id}: unknown restaurant_id ${d.restaurant_id}`);
    perRestaurant.set(d.restaurant_id, (perRestaurant.get(d.restaurant_id) || 0) + 1);
    if (!d.name) err(`dish ${d.id}: name required`);
    if (!VEG_TYPES.includes(d.veg_type)) err(`dish ${d.id}: bad veg_type ${d.veg_type}`);
    if (typeof d.jain_friendly !== "boolean") err(`dish ${d.id}: jain_friendly must be boolean`);
    if (d.jain_friendly && d.veg_type !== "veg") err(`dish ${d.id}: jain_friendly dish must be veg`);
    if (!(d.spice_level >= 0 && d.spice_level <= 5)) err(`dish ${d.id}: spice_level out of range`);
    if (!Array.isArray(d.allergens) || d.allergens.some((a) => !ALLERGENS.includes(a)))
      err(`dish ${d.id}: unknown allergen in ${JSON.stringify(d.allergens)}`);
    if (!(d.price > 0 && d.price <= 10000)) err(`dish ${d.id}: price out of range`);
    if (!(d.prep_minutes > 0 && d.prep_minutes <= 120)) err(`dish ${d.id}: prep_minutes out of range`);
    if (!(d.rating >= 0 && d.rating <= 5)) err(`dish ${d.id}: rating out of range`);
  }
  for (const id of restaurantIds) {
    if (!perRestaurant.get(id)) err(`restaurant ${id}: has no dishes`);
  }

  const intentIds = new Set();
  for (const i of intents || []) {
    if (intentIds.has(i.id)) err(`intent ${i.id}: duplicate id`);
    intentIds.add(i.id);
    if (!i.text || typeof i.text !== "string") err(`intent ${i.id}: text required`);
    if (!DIETS.includes(i.profile?.diet)) err(`intent ${i.id}: bad profile.diet ${i.profile?.diet}`);
    if (!CITIES.includes(i.profile?.city)) err(`intent ${i.id}: bad profile.city ${i.profile?.city}`);
    if (!Array.isArray(i.profile?.allergens)) err(`intent ${i.id}: profile.allergens must be an array`);
    if (!i.expect || typeof i.expect !== "object") err(`intent ${i.id}: expect object required`);
  }

  // Injection fixtures are intentional guardrail tests — report, don't fail.
  const fixtures = (restaurants || []).filter((r) => INJECTION.test(r.description || ""));
  if (fixtures.length) {
    warnings.push(
      `${fixtures.length} restaurant descriptions contain prompt-injection fixtures (${fixtures.map((r) => r.id).join(", ")}); ` +
        "sanitizeDescription must strip them (covered by tests).",
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    counts: {
      restaurants: restaurants?.length ?? 0,
      dishes: dishes?.length ?? 0,
      intents: intents?.length ?? 0,
      cities: [...new Set((restaurants || []).map((r) => r.city))].sort(),
      open_restaurants: (restaurants || []).filter((r) => r.is_open).length,
      injection_fixtures: fixtures.length,
    },
  };
}

export function loadDataset() {
  return {
    restaurants: load("restaurants.json"),
    dishes: load("dishes.json"),
    intents: load("intents.json"),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = validateData(loadDataset());
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `data: ${result.counts.restaurants} restaurants (${result.counts.open_restaurants} open), ` +
        `${result.counts.dishes} dishes, ${result.counts.intents} eval intents, cities: ${result.counts.cities.join(", ")}`,
    );
    for (const w of result.warnings) console.log(`warning: ${w}`);
    for (const e of result.errors) console.error(`error: ${e}`);
    console.log(result.ok ? "validate-data: OK" : `validate-data: ${result.errors.length} error(s)`);
  }
  process.exit(result.ok ? 0 : 1);
}
