import { isAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote everything; neutralise spreadsheet formulas (=, +, -, @) in buyer-typed text.
  return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
};

/** Every order (including cancelled and removed) as a CSV file for Excel / Google Sheets. */
export async function GET() {
  if (!(await isAdmin())) return new Response("Not signed in", { status: 401 });
  const { results: rows } = await db()
    .prepare(
      `SELECT o.code, datetime(o.created_at, '+3 hours') AS nairobi_time, o.status, o.paid, o.hidden, o.location,
              o.customer_name, o.customer_phone, o.note, o.total, o.rating, o.rating_comment,
              (SELECT GROUP_CONCAT(oi.qty || ' x ' || p.name, '; ') FROM order_items oi JOIN products p ON p.id = oi.product_id
               WHERE oi.order_id = o.id) AS items
       FROM orders o ORDER BY o.id`,
    )
    .all<Record<string, unknown>>();
  const head = ["Code", "Time (Nairobi)", "Status", "Paid", "Removed from list", "Deliver to", "Name", "Phone", "Note", "Items", "Total (KES)", "Rating", "Rating comment"];
  const lines = rows.map((r) =>
    [
      r.code, r.nairobi_time, r.status, r.paid ? "yes" : "no", r.hidden ? "yes" : "no", r.location,
      r.customer_name, r.customer_phone ? "+" + r.customer_phone : "", r.note, r.items, r.total,
      r.rating === 1 ? "good" : r.rating === -1 ? "bad" : "", r.rating_comment,
    ].map(cell).join(","),
  );
  const date = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  return new Response("\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ember-orders-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
