export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export interface Profile {
  diet: Diet;
  allergens: string[];
  city: string;
  budget?: number;
  address?: string;
  name?: string;
  email?: string;
  lat?: number;
  lng?: number;
}
export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}
export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}
export interface CartItem {
  dish_id: string;
  quantity: number;
}
export interface Cart {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  items: CartItem[];
  coupon_code?: string | null;
  scheduled_for?: string | null;
  updated_at: number;
}
