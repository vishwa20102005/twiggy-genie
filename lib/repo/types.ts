import type { Cart, Dish, Profile, Restaurant } from "../types";

/**
 * Repository layer: the only seam between domain code (commerce/auth/agent)
 * and storage. Today both repositories are in-memory (catalog = bundled JSON,
 * state = per-instance maps + signed self-contained ids). Swapping in
 * Postgres means implementing these two interfaces and changing the factory
 * in ./index.ts — no handler, guardrail or MCP code changes.
 * See lib/repo/README.md for the Postgres schema and migration steps.
 *
 * Methods are synchronous because the in-memory implementation is; a network
 * database implementation should make them async (Promise<...>) and the call
 * sites in lib/commerce.ts / lib/auth.ts would gain `await`. That is a
 * mechanical change contained to those two files.
 */

export interface StoredUser {
  user_id: string;
  profile: Profile;
  password_hash?: string;
}

export interface StoredConfirmation {
  user_id: string;
  cart: Cart;
  total_inr: number;
  issued_at: number;
  expires_at: number;
  nonce: string;
  /** Set once the confirmation has placed an order (replay tombstone). */
  used?: boolean;
}

export interface StoredOrder {
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: unknown[];
  total_inr: number;
  eta_minutes: number | null;
  placed_at: number;
  delivery_address: string;
  cancelled_at: number | null;
}

export interface CatalogRepository {
  listRestaurants(): Restaurant[];
  getRestaurant(id: string): Restaurant | undefined;
  listDishes(): Dish[];
  getDish(id: string): Dish | undefined;
  dishesForRestaurant(restaurantId: string): Dish[];
  counts(): { restaurants: number; dishes: number; cities: string[] };
}

export interface StateRepository {
  saveUser(user: StoredUser): void;
  findUserByEmail(email: string): StoredUser | undefined;
  saveCart(userId: string, cart: Cart): void;
  cartForUser(userId: string): Cart | undefined;
  deleteCart(userId: string): void;
  saveConfirmation(id: string, confirmation: StoredConfirmation): void;
  getConfirmation(id: string): StoredConfirmation | undefined;
  saveOrder(id: string, order: StoredOrder): void;
  getOrder(id: string): StoredOrder | undefined;
}

export interface Repositories {
  catalog: CatalogRepository;
  state: StateRepository;
}
