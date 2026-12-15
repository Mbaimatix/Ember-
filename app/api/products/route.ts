import { NextResponse } from "next/server";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [products, shop] = await Promise.all([listProducts(), getSettings()]);
  return NextResponse.json({ products, shop }, { headers: { "Cache-Control": "no-store" } });
}
