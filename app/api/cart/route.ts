import { addToCart, clearCart, updateCart, viewCart } from "@/lib/commerce";
import { beginRequest, body, errorResponse, json, queryParams, requireUser, validate } from "@/lib/http";
import { cartQuerySchema, toolSchemas } from "@/lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = beginRequest(req);
  try {
    const q = validate(cartQuerySchema, queryParams(req));
    return json(viewCart(requireUser(req), q), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}

export async function POST(req: Request) {
  const ctx = beginRequest(req);
  try {
    const input = validate(toolSchemas.add_to_cart, await body(req));
    return json(addToCart(requireUser(req), input), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}

export async function DELETE(req: Request) {
  const ctx = beginRequest(req);
  try {
    return json(clearCart(requireUser(req)), 200, ctx);
  } catch (e) {
    return errorResponse(e, ctx);
  }
}

export async function PATCH(req: Request) {
  const ctx = beginRequest(req);
  try { return json(updateCart(requireUser(req), await body(req)), 200, ctx); }
  catch (e) { return errorResponse(e, ctx); }
}
