import { NextResponse } from "next/server";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ products: listProducts(), shop: getSettings() }, { headers: { "Cache-Control": "no-store" } });
}
