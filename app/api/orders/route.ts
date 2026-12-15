import { NextResponse, after } from "next/server";
import { createOrder, orderSchema, StockError } from "@/lib/orders";
import { notifySeller } from "@/lib/notify";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const limit = await rateLimit(`order:${clientIp(req)}`, 5, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Too many orders from this device. Try again in ${limit.retryAfter}s.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const shop = await getSettings();
  if (!shop.open) {
    return NextResponse.json({ error: "The shop is closed right now. Please try again later.", shop }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid order" }, { status: 400 });
  }

  try {
    const order = await createOrder(parsed.data);
    // Alerts run after the response is sent; failures are logged and never affect the order.
    after(() => notifySeller(order));
    return NextResponse.json(
      {
        code: order.code,
        total: order.total,
        location: order.location,
        lines: order.lines,
        token: order.token,
        etaMinutes: shop.etaMinutes,
        products: await listProducts(),
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof StockError) {
      return NextResponse.json({ error: err.message, products: await listProducts() }, { status: 409 });
    }
    console.error("[orders] failed:", err);
    return NextResponse.json({ error: "Could not place the order. Please try again." }, { status: 500 });
  }
}
