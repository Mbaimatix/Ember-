import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { listOrders, todaySummary } from "@/lib/orders";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(
    { orders: listOrders(), removed: listOrders("removed"), products: listProducts(), summary: todaySummary(), shop: getSettings() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
