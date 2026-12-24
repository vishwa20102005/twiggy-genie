
import { addToCart, viewCart, clearCart } from "@/lib/commerce"; import { json, body, requireUser, errorResponse } from "@/lib/http";
export const runtime = "nodejs";
export async function GET(req: Request) { try { return json(viewCart(requireUser(req), Object.fromEntries(new URL(req.url).searchParams))); } catch (e) { return errorResponse(e); } }
export async function POST(req: Request) { try { return json(addToCart(requireUser(req), await body(req))); } catch (e) { return errorResponse(e); } }
export async function DELETE(req: Request) { try { return json(clearCart(requireUser(req))); } catch (e) { return errorResponse(e); } }
