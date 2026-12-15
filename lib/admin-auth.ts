import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "ember_admin";
export const ADMIN_TTL_SECONDS = 12 * 60 * 60;

function sign(exp: number) {
  const pin = process.env.ADMIN_PIN ?? "";
  return crypto.createHmac("sha256", `ember-admin:${pin}`).update(String(exp)).digest("hex");
}

/** Cookie value: "<expiry unix seconds>.<hmac>". Changing ADMIN_PIN logs everyone out. */
export function makeAdminToken() {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS;
  return `${exp}.${sign(exp)}`;
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token || !process.env.ADMIN_PIN) return false;
  const [expStr, mac] = token.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000 || !mac) return false;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(mac);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export function pinMatches(pin: string): boolean {
  const real = process.env.ADMIN_PIN ?? "";
  if (!real) return false;
  const a = crypto.createHash("sha256").update(pin).digest();
  const b = crypto.createHash("sha256").update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return verifyAdminToken(store.get(ADMIN_COOKIE)?.value);
}
