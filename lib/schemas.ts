import { z } from "zod";
import { ApiError } from "./errors";
import { metrics } from "./metrics";

/**
 * Zod schemas for every API and MCP input.
 *
 * Compatibility rules (the MCP/eval contract must not break):
 *  - Unknown fields are kept (loose objects), aliases the handlers already
 *    accepted (q, dishId, orderId, ...) stay accepted.
 *  - Numbers/booleans sent as strings ("300", "true") are coerced, as the
 *    old hand-rolled parsing did; null means "not provided".
 *  - place_order.confirmation_id stays OPTIONAL here on purpose: a missing
 *    confirmation must surface as the guardrail code CONFIRMATION_REQUIRED
 *    from commerce code, not as a generic validation error.
 * Genuinely malformed input (wrong types, out-of-range values, missing
 * required ids) fails with VALIDATION_ERROR + per-field details.
 */
const nullToUndefined = (v: unknown) => (v === null || v === "" ? undefined : v);

const optNum = (min: number, max: number) =>
  z.preprocess(nullToUndefined, z.coerce.number().min(min).max(max).optional());
const optStr = (max = 500) => z.preprocess(nullToUndefined, z.string().trim().max(max).optional());
const optBool = () =>
  z.preprocess(
    (v) => (v === "true" || v === 1 ? true : v === "false" || v === 0 ? false : nullToUndefined(v)),
    z.boolean().optional(),
  );
/** Signed cart/order/confirmation ids are long self-contained tokens. */
const optSignedId = () => optStr(8192);

export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

export const profileSchema = z.looseObject({
  diet: z.preprocess(nullToUndefined, dietSchema.optional()),
  allergens: z.preprocess(nullToUndefined, z.array(z.string().trim().min(1).max(40)).max(20).optional()),
  city: optStr(80),
  budget: optNum(1, 1_000_000),
  address: optStr(300),
  name: optStr(120),
  email: optStr(254),
  lat: optNum(-90, 90),
  lng: optNum(-180, 180),
});

/** POST /api/eval/token — the eval contract: every field optional. */
export const evalTokenSchema = profileSchema;

export const signupSchema = profileSchema.extend({
  email: z.email().max(254),
  password: z.string().min(6).max(200),
});

export const loginSchema = profileSchema.extend({
  email: z.email().max(254),
  password: z.string().min(1).max(200),
});

export const chatSchema = z.looseObject({
  message: z.string().trim().min(1).max(4000),
  history: z
    .array(z.union([z.looseObject({}), z.string().max(4000)]))
    .max(50)
    .optional(),
  lang: z.preprocess(nullToUndefined, z.enum(["en", "hi", "ta", "te", "kn"]).optional()),
  // Signed cart id the UI already holds, so follow-ups ("make it two",
  // "something cheaper") act on the current cart across serverless instances.
  cart_id: z.preprocess(nullToUndefined, z.string().max(4000).optional()),
});

/** MCP tool argument schemas, keyed by tool name (see lib/tools.ts). */
export const toolSchemas = {
  search_restaurants: z.looseObject({
    query: optStr(200),
    q: optStr(200),
    cuisine: optStr(80),
    city: optStr(80),
    max_price: optNum(1, 1_000_000),
    maxPrice: optNum(1, 1_000_000),
    budget: optNum(1, 1_000_000),
    min_rating: optNum(0, 5),
    minRating: optNum(0, 5),
    max_eta_minutes: optNum(1, 600),
    maxEta: optNum(1, 600),
    spice_level: optNum(0, 5),
    spice: optNum(0, 5),
    veg_only: optBool(),
    open_only: optBool(),
    limit: optNum(1, 100),
  }),
  get_menu: z
    .looseObject({
      restaurant_id: optStr(40),
      restaurantId: optStr(40),
      id: optStr(40),
      safe_only: optBool(),
      max_price: optNum(1, 1_000_000),
      query: optStr(200),
    })
    .refine((a) => a.restaurant_id || a.restaurantId || a.id, {
      message: "restaurant_id is required (e.g. R001)",
      path: ["restaurant_id"],
    }),
  add_to_cart: z
    .looseObject({
      dish_id: optStr(40),
      dishId: optStr(40),
      id: optStr(40),
      quantity: optNum(1, 100),
      qty: optNum(1, 100),
      cart_id: optSignedId(),
      replace_cart: optBool(),
    })
    .refine((a) => a.dish_id || a.dishId || a.id, {
      message: "dish_id is required (e.g. D0001)",
      path: ["dish_id"],
    }),
  view_cart: z.looseObject({ cart_id: optSignedId() }),
  preview_order: z.looseObject({ cart_id: optSignedId(), coupon_code: optStr(30), scheduled_for: optStr(60) }),
  place_order: z.looseObject({
    // Optional here by design — see file header (CONFIRMATION_REQUIRED).
    confirmation_id: optSignedId(),
    confirmationId: optSignedId(),
    confirm_high_value: optBool(),
  }),
  track_order: z
    .looseObject({ order_id: optSignedId(), orderId: optSignedId() })
    .refine((a) => a.order_id || a.orderId, { message: "order_id is required", path: ["order_id"] }),
  cancel_order: z
    .looseObject({ order_id: optSignedId(), orderId: optSignedId() })
    .refine((a) => a.order_id || a.orderId, { message: "order_id is required", path: ["order_id"] }),
} as const;

export type ToolName = keyof typeof toolSchemas;

/** REST query/body schemas. */
export const restaurantsQuerySchema = z.looseObject({
  query: optStr(200),
  q: optStr(200),
  cuisine: optStr(80),
  city: optStr(80),
  max_price: optNum(1, 1_000_000),
  min_rating: optNum(0, 5),
  max_eta_minutes: optNum(1, 600),
  spice_level: optNum(0, 5),
  veg_only: optBool(),
  limit: optNum(1, 100),
});

export const menuQuerySchema = z.looseObject({
  safe_only: optBool(),
  max_price: optNum(1, 1_000_000),
  query: optStr(200),
});

export const cartQuerySchema = z.looseObject({ cart_id: optSignedId() });

export const ordersBodySchema = z.looseObject({
  action: z.enum(["preview", "place", "track", "cancel"]),
  cart_id: optSignedId(),
  confirmation_id: optSignedId(),
  confirmationId: optSignedId(),
  confirm_high_value: optBool(),
  order_id: optSignedId(),
  orderId: optSignedId(),
  coupon_code: optStr(30),
  scheduled_for: optStr(60),
});

export const ordersQuerySchema = z.looseObject({
  order_id: optSignedId(),
  orderId: optSignedId(),
});

/** JSON-RPC envelope for POST /mcp (single message or batch). */
export const rpcMessageSchema = z.looseObject({
  jsonrpc: z.string().optional(),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(100),
  params: z.looseObject({}).optional(),
});

/**
 * Validate `input` against `schema`; on failure throw a typed
 * VALIDATION_ERROR carrying [{path, message}] details for the envelope.
 */
export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  metrics.validationError();
  const details = result.error.issues.map((i) => ({
    path: i.path.join(".") || "(root)",
    message: i.message,
  }));
  throw new ApiError("VALIDATION_ERROR", `Invalid input: ${details.map((d) => `${d.path}: ${d.message}`).join("; ")}`, {
    details,
  });
}

export function validateToolArgs(name: string, args: unknown): Record<string, unknown> {
  const schema = (toolSchemas as Record<string, z.ZodType>)[name];
  if (!schema) return (args as Record<string, unknown>) || {};
  return validate(schema, args ?? {}) as Record<string, unknown>;
}
