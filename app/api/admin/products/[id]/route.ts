import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

// Either { stock: n } to set an exact number, or { delta: +1 / -1 } to nudge it.
const bodySchema = z.union([
  z.object({ stock: z.number().int().min(0).max(9999) }),
  z.object({ delta: z.number().int().min(-100).max(100) }),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Stock must be a whole number from 0 to 9999" }, { status: 400 });
  const conn = db();
  // RETURNING gives back the new stock from the same statement, so no second read is needed.
  const row =
    "stock" in parsed.data
      ? await conn.prepare("UPDATE products SET stock = ?1 WHERE id = ?2 RETURNING stock").bind(parsed.data.stock, id).first<{ stock: number }>()
      : await conn
          .prepare("UPDATE products SET stock = MIN(9999, MAX(0, stock + ?1)) WHERE id = ?2 RETURNING stock")
          .bind(parsed.data.delta, id)
          .first<{ stock: number }>();
  if (!row) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  return NextResponse.json({ ok: true, stock: row.stock });
}
