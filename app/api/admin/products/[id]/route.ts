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
  const r =
    "stock" in parsed.data
      ? conn.prepare("UPDATE products SET stock = ? WHERE id = ?").run(parsed.data.stock, id)
      : conn
          .prepare("UPDATE products SET stock = MIN(9999, MAX(0, stock + ?)) WHERE id = ?")
          .run(parsed.data.delta, id);
  if (r.changes !== 1) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  const row = conn.prepare("SELECT stock FROM products WHERE id = ?").get(id) as { stock: number };
  return NextResponse.json({ ok: true, stock: row.stock });
}
