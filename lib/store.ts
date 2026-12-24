import { makeToken, readToken, newId } from "./crypto";
import type { Profile, Cart } from "./types";
/**
 * State strategy for serverless: tokens, cart ids and order ids are SIGNED and
 * self-contained, so a flow works even if each request lands on a fresh
 * instance. An in-memory map is kept as a warm cache (same-instance fast path
 * + "view my cart" without an id), never as the only copy.
 */
const g = globalThis as any;
g.__twiggy = g.__twiggy || { users: new Map(), cartsByUser: new Map(), orders: new Map(), confirmations: new Map() };
export const store = g.__twiggy as {
  users: Map<string, any>;
  cartsByUser: Map<string, Cart>;
  orders: Map<string, any>;
  confirmations: Map<string, any>;
};

export interface AuthUser {
  user_id: string;
  profile: Profile;
}
export function issueToken(user: AuthUser): string {
  return makeToken({ sub: user.user_id, profile: user.profile, iat: Date.now() });
}
export function userFromToken(token?: string | null): AuthUser | null {
  const t = readToken<any>(token);
  if (!t?.sub || !t?.profile) return null;
  return { user_id: t.sub, profile: t.profile };
}
export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : null;
}
export function encodeCart(cart: Cart): string {
  return "cart_" + makeToken(cart);
}
export function decodeCart(id?: string | null): Cart | null {
  if (!id?.startsWith("cart_")) return null;
  return readToken<Cart>(id.slice(5));
}
export function encodeOrder(order: any): string {
  return "ord_" + makeToken(order);
}
export function decodeOrder(id?: string | null): any | null {
  if (!id?.startsWith("ord_")) return null;
  return readToken<any>(id.slice(4));
}
export function encodeConfirmation(c: any): string {
  return "cnf_" + makeToken(c);
}
export function decodeConfirmation(id?: string | null): any | null {
  if (!id?.startsWith("cnf_")) return null;
  return readToken<any>(id.slice(4));
}
export { newId };
