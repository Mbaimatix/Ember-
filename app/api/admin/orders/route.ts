import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { listOrders, todaySummary } from "@/lib/orders";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const [orders, removed, products, summary, shop] = await Promise.all([
    listOrders(),
    listOrders("removed"),
    listProducts(),
    todaySummary(),
    getSettings(),
  ]);
  return NextResponse.json(
    { orders, removed, products, summary, shop },
    { headers: { "Cache-Control": "no-store" } },
  );
}
