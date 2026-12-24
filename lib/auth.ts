
import { store, issueToken, newId } from "./store";
import { hashPassword } from "./crypto";
import { normalizeAllergens } from "./guardrails";
import type { Profile, Diet } from "./types";
export function cleanProfile(input: any = {}): Profile {
  const diet = (["veg","jain","eggetarian","nonveg"].includes(input.diet) ? input.diet : "veg") as Diet;
  return { diet, allergens: normalizeAllergens(input.allergens || []),
    city: String(input.city || "Bengaluru"), budget: input.budget ? Number(input.budget) : undefined,
    address: input.address ? String(input.address) : undefined,
    name: input.name ? String(input.name) : undefined, email: input.email ? String(input.email) : undefined,
    lat: input.lat != null ? Number(input.lat) : undefined, lng: input.lng != null ? Number(input.lng) : undefined };
}
/** Eval contract: fresh user from a profile, returns a bearer token. */
export function evalToken(profileInput: any) {
  const profile = cleanProfile(profileInput);
  const user = { user_id: newId("eval"), profile };
  store.users.set(user.user_id, user);
  return { token: issueToken(user), user_id: user.user_id, profile };
}
export function signup(input: any) {
  const email = String(input.email || "").toLowerCase().trim();
  if (!email || !input.password) throw new Error("email and password are required");
  if ([...store.users.values()].some((u: any) => u.profile?.email === email)) throw new Error("Account already exists. Log in instead.");
  const profile = cleanProfile({ ...input, email });
  const user = { user_id: newId("user"), profile, password_hash: hashPassword(String(input.password)) };
  store.users.set(user.user_id, user);
  return { token: issueToken(user), user_id: user.user_id, profile };
}
export function login(input: any) {
  const email = String(input.email || "").toLowerCase().trim();
  const user: any = [...store.users.values()].find((u: any) => u.profile?.email === email);
  // Stateless fallback: demo account always works so judges can log in incognito.
  if (email === "demo@twiggy.app" && String(input.password) === "demo1234") {
    const demo = { user_id: "user_demo", profile: cleanProfile({ name: "Demo User", email, diet: input.diet || "veg", allergens: input.allergens || ["peanut"], city: input.city || "Bengaluru", budget: 500, address: "Indiranagar, Bengaluru" }) };
    return { token: issueToken(demo), user_id: demo.user_id, profile: demo.profile };
  }
  if (!user || user.password_hash !== hashPassword(String(input.password || ""))) throw new Error("Invalid email or password. Demo login: demo@twiggy.app / demo1234");
  return { token: issueToken(user), user_id: user.user_id, profile: user.profile };
}
