import { NextResponse } from "next/server";
import { z } from "zod";
import { buyerCancel, rateOrder, trackOrder } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE = /^EMB-[A-Z0-9]{4}$/;

/** The buyer's own order: GET /api/orders/EMB-XXXX?t=<token> */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!(await rateLimit(`track:${clientIp(req)}`, 60, 60_000)).ok) return NextResponse.json({ error: "Slow down" }, { status: 429 });
  const code = (await params).code;
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const order = CODE.test(code) ? await trackOrder(code, token) : null;
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  return NextResponse.json({ order }, { headers: { "Cache-Control": "no-store" } });
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), token: z.string().max(64) }),
  z.object({
    action: z.literal("rate"),
    token: z.string().max(64),
    rating: z.union([z.literal(1), z.literal(-1)]),
    comment: z.string().trim().max(200).optional().transform((v) => (v ? v : null)),
  }),
]);

/** Buyer actions on their own order: cancel (first 2 minutes) or rate (once delivered). */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!(await rateLimit(`buyer:${clientIp(req)}`, 20, 60_000)).ok) return NextResponse.json({ error: "Slow down" }, { status: 429 });
  const code = (await params).code;
  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!CODE.test(code) || !parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const d = parsed.data;
  const r = d.action === "cancel" ? await buyerCancel(code, d.token) : await rateOrder(code, d.token, d.rating, d.comment);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ok: true, order: await trackOrder(code, d.token) });
}
