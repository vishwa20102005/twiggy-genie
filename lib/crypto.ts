import { createHmac, createHash, randomUUID, timingSafeEqual } from "crypto";
const SECRET = process.env.TWIGGY_SECRET || "twiggy-genie-dev-secret-change-in-prod";
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString();
function sign(payload: string) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}
/** Signed, self-contained token: payload.signature — survives serverless instance changes. */
export function makeToken(data: any): string {
  const p = b64(JSON.stringify(data));
  return p + "." + sign(p);
}
export function readToken<T = any>(token?: string | null): T | null {
  if (!token || !token.includes(".")) return null;
  const [p, sig] = token.split(".");
  try {
    const a = Buffer.from(sign(p)),
      b = Buffer.from(sig || "");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return JSON.parse(unb64(p)) as T;
  } catch {
    return null;
  }
}
export const newId = (prefix: string) => prefix + "_" + randomUUID().slice(0, 8);
export const hashPassword = (pw: string) =>
  createHash("sha256")
    .update(SECRET + ":" + pw)
    .digest("hex");
