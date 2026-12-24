import { recommendations } from "@/lib/commerce";
import { beginRequest, errorResponse, json, requireUser } from "@/lib/http";
export const runtime="nodejs"; export const dynamic="force-dynamic";
export async function GET(req:Request){const ctx=beginRequest(req);try{return json(recommendations(requireUser(req)),200,ctx);}catch(e){return errorResponse(e,ctx);}}
