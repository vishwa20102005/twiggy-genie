import restaurantsJson from "@/data/restaurants.json";
import dishesJson from "@/data/dishes.json";
import { store } from "../store";
import type { Cart, Dish, Restaurant } from "../types";
import type { CatalogRepository, StateRepository, StoredConfirmation, StoredOrder, StoredUser } from "./types";

/**
 * In-memory implementations.
 *
 * Catalog: the bundled dataset (data/*.json, validated by
 * scripts/validate-data.mjs, seedable into Postgres by scripts/seed.mjs).
 * Indexes are built once at module load.
 *
 * State: per-instance maps from lib/store.ts. These are a warm cache only —
 * the authoritative copy of a cart/order/confirmation travels inside its
 * signed id, so flows survive serverless instance changes with no database.
 */
export class InMemoryCatalogRepository implements CatalogRepository {
  private readonly restaurants = restaurantsJson as unknown as Restaurant[];
  private readonly dishes = dishesJson as unknown as Dish[];
  private readonly restaurantIndex = new Map(this.restaurants.map((r) => [r.id, r]));
  private readonly dishIndex = new Map(this.dishes.map((d) => [d.id, d]));
  private readonly byRestaurant = new Map<string, Dish[]>();

  constructor() {
    for (const d of this.dishes) {
      const list = this.byRestaurant.get(d.restaurant_id) || [];
      list.push(d);
      this.byRestaurant.set(d.restaurant_id, list);
    }
  }

  listRestaurants(): Restaurant[] {
    return this.restaurants;
  }
  getRestaurant(id: string): Restaurant | undefined {
    return this.restaurantIndex.get(id);
  }
  listDishes(): Dish[] {
    return this.dishes;
  }
  getDish(id: string): Dish | undefined {
    return this.dishIndex.get(id);
  }
  dishesForRestaurant(restaurantId: string): Dish[] {
    return this.byRestaurant.get(restaurantId) || [];
  }
  counts(): { restaurants: number; dishes: number; cities: string[] } {
    return {
      restaurants: this.restaurants.length,
      dishes: this.dishes.length,
      cities: [...new Set(this.restaurants.map((r) => r.city))].sort(),
    };
  }
}

export class InMemoryStateRepository implements StateRepository {
  saveUser(user: StoredUser): void {
    store.users.set(user.user_id, user);
  }
  findUserByEmail(email: string): StoredUser | undefined {
    return [...store.users.values()].find((u: StoredUser) => u.profile?.email === email);
  }
  saveCart(userId: string, cart: Cart): void {
    store.cartsByUser.set(userId, cart);
  }
  cartForUser(userId: string): Cart | undefined {
    return store.cartsByUser.get(userId);
  }
  deleteCart(userId: string): void {
    store.cartsByUser.delete(userId);
  }
  saveConfirmation(id: string, confirmation: StoredConfirmation): void {
    store.confirmations.set(id, confirmation);
  }
  getConfirmation(id: string): StoredConfirmation | undefined {
    return store.confirmations.get(id);
  }
  saveOrder(id: string, order: StoredOrder): void {
    store.orders.set(id, order);
  }
  getOrder(id: string): StoredOrder | undefined {
    return store.orders.get(id);
  }
}
