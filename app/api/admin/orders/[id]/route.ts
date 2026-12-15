import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { hideDeliveredOrder, restoreOrder, setOrderPaid, setOrderStatus } from "@/lib/orders";
import { ORDER_STATUSES } from "@/lib/catalog";

export const runtime = "nodejs";

// A status change, { paid } to mark payment, or { hidden: false } to put a removed order back on the list.
const bodySchema = z.union([
  z.object({ status: z.enum(ORDER_STATUSES) }),
  z.object({ paid: z.boolean() }),
  z.object({ hidden: z.literal(false) }),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Bad order id" }, { status: 400 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad status" }, { status: 400 });
  const d = parsed.data;
  const r = "status" in d ? await setOrderStatus(id, d.status) : "paid" in d ? await setOrderPaid(id, d.paid) : await restoreOrder(id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ok: true });
}

/** Removes a delivered order from the admin list (it still counts in today's revenue). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Bad order id" }, { status: 400 });
  const r = await hideDeliveredOrder(id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ok: true });
}
