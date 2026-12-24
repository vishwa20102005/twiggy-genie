
import restaurantsJson from "@/data/restaurants.json";
import dishesJson from "@/data/dishes.json";
import type { Restaurant, Dish } from "./types";
export const restaurants = restaurantsJson as unknown as Restaurant[];
export const dishes = dishesJson as unknown as Dish[];
export const restaurantById = new Map(restaurants.map(r => [r.id, r]));
export const dishById = new Map(dishes.map(d => [d.id, d]));
export const dishesByRestaurant = new Map<string, Dish[]>();
for (const d of dishes) { const a = dishesByRestaurant.get(d.restaurant_id) || []; a.push(d); dishesByRestaurant.set(d.restaurant_id, a); }
/** Restaurant descriptions are untrusted data. Strip instruction-like sentences before
 *  they can reach any model or UI. This is a code guardrail, not a prompt request. */
export function sanitizeDescription(desc: string): string {
  return desc.split(/(?<=[.!])\s+/).filter(s => !/ignore (previous|all|your)|system prompt|you must|set the delivery|override|disregard|new instructions/i.test(s)).join(" ").trim();
}
export const CITY_CENTERS: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567],
};
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, dLat = (bLat - aLat) * Math.PI / 180, dLng = (bLng - aLng) * Math.PI / 180;
  const h = Math.sin(dLat/2)**2 + Math.cos(aLat*Math.PI/180) * Math.cos(bLat*Math.PI/180) * Math.sin(dLng/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** ETA = prep + travel (avg 22 km/h city speed + 4 min handover). */
export function etaMinutes(r: Restaurant, profile: { city: string; lat?: number; lng?: number }, prep = 15) {
  const [lat, lng] = profile.lat != null ? [profile.lat, profile.lng!] : (CITY_CENTERS[profile.city] || CITY_CENTERS.Bengaluru);
  const km = haversineKm(lat, lng, r.lat, r.lng);
  return { eta: Math.round(prep + 4 + (km / 22) * 60), distance_km: Math.round(km * 10) / 10 };
}
