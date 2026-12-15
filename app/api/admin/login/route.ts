import { NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_TTL_SECONDS, makeAdminToken, pinMatches } from "@/lib/admin-auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const limit = await rateLimit(`login:${clientIp(req)}`, 8, 5 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });

  const body = (await req.json().catch(() => null)) as { pin?: unknown } | null;
  const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
  if (!/^\d{4,8}$/.test(pin) || !pinMatches(pin)) {
    return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, makeAdminToken(), {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_TTL_SECONDS,
    secure: new URL(req.url).protocol === "https:", // https on Cloudflare; plain http for local dev
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
