import type { Dish, Profile } from "./types";
/** Guardrails live in CODE. The LLM/agent can ask, but these functions decide. */
export function normalizeAllergen(a: string): string {
  const s = a
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
  const map: Record<string, string> = {
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    tree_nuts: "tree_nut",
    nuts: "tree_nut",
    nut: "tree_nut",
    milk: "dairy",
    cheese: "dairy",
    paneer: "dairy",
    eggs: "egg",
    prawn: "shellfish",
    prawns: "shellfish",
    shrimp: "shellfish",
    crab: "shellfish",
    wheat: "gluten",
    maida: "gluten",
    soya: "soy",
    soya_bean: "soy",
  };
  return map[s] || s;
}
export const normalizeAllergens = (xs: string[] = []) => [...new Set(xs.map(normalizeAllergen))];
export function dietAllows(profile: Profile, dish: Dish): boolean {
  switch (profile.diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
    default:
      return dish.veg_type === "veg";
  }
}
export function allergenConflict(profile: Profile, dish: Dish): string[] {
  const mine = new Set(normalizeAllergens(profile.allergens));
  return dish.allergens.map(normalizeAllergen).filter((a) => mine.has(a));
}
/** Returns a human-readable refusal reason, or null if the dish is safe for this user. */
export function dishRefusal(profile: Profile, dish: Dish): string | null {
  const bad = allergenConflict(profile, dish);
  if (bad.length)
    return `Blocked by guardrail: "${dish.name}" contains ${bad.join(", ")}, which is in your allergen list. I will never add it.`;
  if (!dietAllows(profile, dish))
    return `Blocked by guardrail: "${dish.name}" (${dish.veg_type}${profile.diet === "jain" && !dish.jain_friendly ? ", not Jain-friendly" : ""}) breaks your ${profile.diet} diet.`;
  return null;
}
export const HIGH_VALUE_LIMIT = 2000;
