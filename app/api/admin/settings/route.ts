import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { saveSettings } from "@/lib/settings";

export const runtime = "nodejs";

const schema = z.object({ open: z.boolean().optional(), etaMinutes: z.number().int().min(5).max(180).optional() });

export async function PATCH(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Delivery time must be 5 to 180 minutes" }, { status: 400 });
  return NextResponse.json({ shop: await saveSettings(parsed.data) });
}
