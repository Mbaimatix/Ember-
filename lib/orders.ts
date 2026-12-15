import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { db, failIfNoRowChanged } from "./db";
import { LOCATIONS, LOW_STOCK, MAX_PER_ITEM, OTHER_PLACE, PLACE_MAX, placeLabel, type OrderStatus } from "./catalog";

/** Normalises a Kenyan mobile number to 2547XXXXXXXX / 2541XXXXXXXX, or returns null. */
export function normalizeKenyanPhone(input: string): string | null {
  const s = input.replace(/[\s\-()]/g, "");
  if (/^0[17]\d{8}$/.test(s)) return "254" + s.slice(1);
  if (/^\+?254[17]\d{8}$/.test(s)) return s.replace(/^\+/, "");
  return null;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const orderSchema = z.object({
  items: z
    .array(z.object({ id: z.string().min(1).max(64), qty: z.number().int().min(1).max(MAX_PER_ITEM) }))
    .min(1, "Your cart is empty")
    .max(20)
    .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "Duplicate items in cart"),
  location: z.enum(LOCATIONS, { message: "Choose a delivery point" }),
  name: optionalText(40),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = normalizeKenyanPhone(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Phone must look like 07xxxxxxxx, 01xxxxxxxx or +2547xxxxxxxx" });
        return z.NEVER;
      }
      return n;
    }),
  note: optionalText(120),
  place: optionalText(PLACE_MAX),
}).superRefine((o, ctx) => {
  if (o.location === OTHER_PLACE && (!o.place || o.place.length < 3)) {
    ctx.addIssue({ code: "custom", path: ["place"], message: "Tell us exactly where you are" });
  }
});

export type OrderInput = z.infer<typeof orderSchema>;

export class StockError extends Error {}

export type CreatedOrder = {
  id: number;
  code: string;
  total: number;
  location: string;
  name: string | null;
  phone: string | null;
  note: string | null;
  createdAt: string;
  lines: { id: string; name: string; qty: number; unitPrice: number }[];
  /** Secret the buyer's browser keeps so only it can track, cancel or rate this order. */
  token: string;
  /** Products this order pushed to the low-stock line or to zero. */
  lowStock: { name: string; stock: number }[];
};

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
function makeCode() {
  const b = crypto.randomBytes(4);
  return "EMB-" + Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
}

type Result = { ok: true } | { ok: false; error: string };

const errorText = (err: unknown) => (err instanceof Error ? `${err.message} ${String(err.cause ?? "")}` : String(err));

/**
 * Creates an order and decrements stock in ONE D1 batch (a single transaction).
 * Prices come from the DB, never from the client. Each line is a conditional
 * UPDATE ... WHERE stock >= qty followed by a guard that throws if that UPDATE changed no row,
 * so if any line wants more than is left the whole batch rolls back: no stock moves and no
 * order or order_items rows are written.
 */
export async function createOrder(input: OrderInput): Promise<CreatedOrder> {
  const conn = db();
  const ids = input.items.map((i) => i.id);
  const { results: found } = await conn
    .prepare(`SELECT id, name, price, stock FROM products WHERE id IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`)
    .bind(...ids)
    .all<{ id: string; name: string; price: number; stock: number }>();
  const byId = new Map(found.map((p) => [p.id, p]));

  // Friendly pre-check. The batch below is what actually guarantees there is no overselling.
  const lines: CreatedOrder["lines"] = [];
  for (const item of input.items) {
    const p = byId.get(item.id);
    if (!p) throw new StockError("One of the items is no longer available. Refresh and try again.");
    if (p.stock < item.qty) throw new StockError(p.stock === 0 ? `${p.name} is sold out` : `Only ${p.stock} ${p.name} left`);
    lines.push({ id: p.id, name: p.name, qty: item.qty, unitPrice: p.price });
  }
  const total = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const createdAt = new Date().toISOString();
    const token = crypto.randomBytes(16).toString("hex");
    const where = placeLabel(input.location, input.place);
    const stmts: D1PreparedStatement[] = [];
    for (const l of lines) {
      stmts.push(
        conn.prepare("UPDATE products SET stock = stock - ?1 WHERE id = ?2 AND stock >= ?1 RETURNING stock").bind(l.qty, l.id),
        failIfNoRowChanged(conn, `OUT_OF_STOCK:${l.id}`),
      );
    }
    stmts.push(
      conn
        .prepare(
          `INSERT INTO orders (code, created_at, location, customer_name, customer_phone, note, total, status, token)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'new', ?8) RETURNING id`,
        )
        .bind(code, createdAt, where, input.name, input.phone, input.note, total, token),
    );
    for (const l of lines) {
      stmts.push(
        conn
          .prepare("INSERT INTO order_items (order_id, product_id, qty, unit_price) VALUES ((SELECT id FROM orders WHERE code = ?1), ?2, ?3, ?4)")
          .bind(code, l.id, l.qty, l.unitPrice),
      );
    }

    let results: D1Result[];
    try {
      results = await conn.batch(stmts);
    } catch (err) {
      const msg = errorText(err);
      if (/UNIQUE constraint failed: orders\.code/.test(msg)) continue; // order code clash: retry with a new one
      if (/malformed JSON|OUT_OF_STOCK|CHECK constraint failed/i.test(msg)) {
        // Someone else bought the last ones between the pre-check and the batch. Nothing was written.
        const { results: now } = await conn
          .prepare(`SELECT id, name, stock FROM products WHERE id IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`)
          .bind(...ids)
          .all<{ id: string; name: string; stock: number }>();
        const short = input.items.map((i) => ({ i, p: now.find((p) => p.id === i.id) })).find(({ i, p }) => !p || p.stock < i.qty);
        if (!short?.p) throw new StockError("One of the items is no longer available. Refresh and try again.");
        throw new StockError(short.p.stock === 0 ? `${short.p.name} is sold out` : `Only ${short.p.stock} ${short.p.name} left`);
      }
      throw err;
    }

    // Every stock UPDATE must have changed exactly one row (the guard already enforces this).
    const lowStock: CreatedOrder["lowStock"] = [];
    for (let i = 0; i < lines.length; i++) {
      const r = results[i * 2];
      if (r.meta.changes !== 1) throw new Error(`Stock update for ${lines[i].id} changed ${r.meta.changes} rows`);
      const left = (r.results[0] as { stock: number }).stock;
      const before = left + lines[i].qty;
      if ((before > LOW_STOCK && left <= LOW_STOCK) || (before > 0 && left === 0)) lowStock.push({ name: lines[i].name, stock: left });
    }
    const id = (results[lines.length * 2].results[0] as { id: number }).id;
    return { id, code, total, location: where, name: input.name, phone: input.phone, note: input.note, createdAt, lines, token, lowStock };
  }
  throw new Error("Could not generate a unique order code");
}

export type AdminOrder = {
  id: number;
  code: string;
  createdAt: string;
  location: string;
  name: string | null;
  phone: string | null;
  note: string | null;
  total: number;
  status: OrderStatus;
  paid: boolean;
  rating: 1 | -1 | null;
  ratingComment: string | null;
  /** Earlier non-cancelled orders from the same phone number. */
  prevOrders: number;
  items: { productId: string; name: string; qty: number; unitPrice: number }[];
};

/** Orders for the admin list, newest first. Cancelled and removed (hidden) orders stay in the
 *  database but are not listed. Removed delivered orders still count in todaySummary(). */
export async function listOrders(view: "active" | "removed" = "active", limit = 100): Promise<AdminOrder[]> {
  const where = view === "removed" ? "o.status = 'delivered' AND o.hidden = 1" : "o.status != 'cancelled' AND o.hidden = 0";
  const conn = db();
  const [ordersRes, itemsRes] = await conn.batch([
    conn
      .prepare(
        `SELECT o.id, o.code, o.created_at AS createdAt, o.location, o.customer_name AS name, o.customer_phone AS phone,
                o.note, o.total, o.status, o.paid, o.rating, o.rating_comment AS ratingComment,
                CASE WHEN o.customer_phone IS NULL THEN 0 ELSE
                  (SELECT COUNT(*) FROM orders p WHERE p.customer_phone = o.customer_phone AND p.id < o.id AND p.status != 'cancelled')
                END AS prevOrders
         FROM orders o WHERE ${where} ORDER BY o.id DESC LIMIT ?1`,
      )
      .bind(limit),
    conn
      .prepare(
        `SELECT oi.order_id AS orderId, oi.product_id AS productId, p.name, oi.qty, oi.unit_price AS unitPrice
         FROM order_items oi JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id IN (SELECT o.id FROM orders o WHERE ${where} ORDER BY o.id DESC LIMIT ?1)`,
      )
      .bind(limit),
  ]);
  const orders = (ordersRes.results as (Omit<AdminOrder, "items" | "paid"> & { paid: number })[]).map((r) => ({ ...r, paid: !!r.paid }));
  const items = itemsRes.results as (AdminOrder["items"][number] & { orderId: number })[];
  return orders.map((o) => ({
    ...o,
    items: items
      .filter((i) => i.orderId === o.id)
      .map((i) => ({ productId: i.productId, name: i.name, qty: i.qty, unitPrice: i.unitPrice })),
  }));
}

/** Changes status. Cancelling returns the stock. A cancelled order is final. */
export async function setOrderStatus(id: number, status: OrderStatus): Promise<Result> {
  const conn = db();
  const row = await conn.prepare("SELECT status FROM orders WHERE id = ?1").bind(id).first<{ status: OrderStatus }>();
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status === status) return { ok: true };
  if (row.status === "cancelled") return { ok: false, error: "This order was cancelled and its stock returned" };
  if (status === "cancelled") {
    // One transaction: put every line's qty back, then mark the order cancelled. Both statements
    // only act while the order is not yet cancelled, so a double cancel can't return stock twice.
    const [, flip] = await conn.batch([
      conn
        .prepare(
          `UPDATE products SET stock = stock + (SELECT oi.qty FROM order_items oi WHERE oi.order_id = ?1 AND oi.product_id = products.id)
           WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?1)
             AND (SELECT status FROM orders WHERE id = ?1) != 'cancelled'`,
        )
        .bind(id),
      conn.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?1 AND status != 'cancelled'").bind(id),
    ]);
    if (flip.meta.changes !== 1) return { ok: false, error: "This order was cancelled and its stock returned" };
    return { ok: true };
  }
  const r = await conn.prepare("UPDATE orders SET status = ?1 WHERE id = ?2 AND status != 'cancelled'").bind(status, id).run();
  if (r.meta.changes !== 1) return { ok: false, error: "This order was cancelled and its stock returned" };
  return { ok: true };
}

/** Removes a delivered order from the admin list. It stays in the database and keeps counting
 *  in today's revenue; only delivered orders can be removed. */
export async function hideDeliveredOrder(id: number): Promise<Result> {
  const conn = db();
  const row = await conn.prepare("SELECT status FROM orders WHERE id = ?1").bind(id).first<{ status: OrderStatus }>();
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "delivered") return { ok: false, error: "Only delivered orders can be removed" };
  await conn.prepare("UPDATE orders SET hidden = 1 WHERE id = ?1 AND status = 'delivered'").bind(id).run();
  return { ok: true };
}

/** Marks an order paid or unpaid. */
export async function setOrderPaid(id: number, paid: boolean): Promise<Result> {
  const r = await db().prepare("UPDATE orders SET paid = ?1 WHERE id = ?2").bind(paid ? 1 : 0, id).run();
  return r.meta.changes ? { ok: true } : { ok: false, error: "Order not found" };
}

/** Puts a removed order back on the admin list. */
export async function restoreOrder(id: number): Promise<Result> {
  const r = await db().prepare("UPDATE orders SET hidden = 0 WHERE id = ?1").bind(id).run();
  return r.meta.changes ? { ok: true } : { ok: false, error: "Order not found" };
}

/** Today's numbers (Nairobi time, UTC+3), ignoring cancelled orders. Removed delivered orders count. */
export async function todaySummary() {
  const conn = db();
  const today = "date(o.created_at, '+3 hours') = date('now', '+3 hours') AND o.status != 'cancelled'";
  const [totalsRes, perProductRes] = await conn.batch([
    conn.prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue,
              COALESCE(SUM(CASE WHEN paid = 1 THEN total END), 0) AS collected
       FROM orders o WHERE ${today}`,
    ),
    conn.prepare(
      `SELECT p.id, p.name, COALESCE(SUM(CASE WHEN ${today} THEN oi.qty END), 0) AS sticks
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id
       GROUP BY p.id ORDER BY p.sort`,
    ),
  ]);
  const totals = totalsRes.results[0] as { orders: number; revenue: number; collected: number };
  const perProduct = perProductRes.results as { id: string; name: string; sticks: number }[];
  return { ...totals, owed: totals.revenue - totals.collected, perProduct };
}

export function orderSummaryText(o: CreatedOrder) {
  const lines = o.lines.map((l) => `${l.qty} x ${l.name} (KES ${l.qty * l.unitPrice})`).join("\n");
  const who = [o.name, o.phone ? `+${o.phone}` : null].filter(Boolean).join(", ");
  return [
    `Order ${o.code}`,
    lines,
    `Total: KES ${o.total}`,
    `Deliver to: ${o.location}`,
    who ? `Buyer: ${who}` : null,
    o.note ? `Note: ${o.note}` : null,
    "Pay on delivery (cash or M-Pesa)",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------- Buyer side: tracking, self-cancel and rating (all need the order's secret token) ----------

export const SELF_CANCEL_MS = 2 * 60_000;

export type TrackedOrder = {
  code: string;
  status: OrderStatus;
  createdAt: string;
  location: string;
  total: number;
  lines: { id: string; name: string; qty: number; unitPrice: number }[];
  rating: 1 | -1 | null;
  canCancelUntil: string | null;
};

async function findByToken(code: string, token: string) {
  const row = await db()
    .prepare("SELECT id, code, status, created_at AS createdAt, location, total, rating, token FROM orders WHERE code = ?1")
    .bind(code)
    .first<{ id: number; code: string; status: OrderStatus; createdAt: string; location: string; total: number; rating: 1 | -1 | null; token: string | null }>();
  if (!row || !row.token || token.length !== row.token.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(token), Buffer.from(row.token))) return null;
  return row;
}

export async function trackOrder(code: string, token: string): Promise<TrackedOrder | null> {
  const row = await findByToken(code, token);
  if (!row) return null;
  const { results: lines } = await db()
    .prepare(
      `SELECT oi.product_id AS id, p.name, oi.qty, oi.unit_price AS unitPrice
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?1`,
    )
    .bind(row.id)
    .all<TrackedOrder["lines"][number]>();
  const until = new Date(Date.parse(row.createdAt) + SELF_CANCEL_MS);
  return {
    code: row.code,
    status: row.status,
    createdAt: row.createdAt,
    location: row.location,
    total: row.total,
    lines,
    rating: row.rating,
    canCancelUntil: row.status === "new" && until.getTime() > Date.now() ? until.toISOString() : null,
  };
}

export async function buyerCancel(code: string, token: string): Promise<Result> {
  const row = await findByToken(code, token);
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "new") return { ok: false, error: "The seller has already picked up this order" };
  if (Date.now() - Date.parse(row.createdAt) > SELF_CANCEL_MS) return { ok: false, error: "The 2-minute cancel window has passed" };
  return setOrderStatus(row.id, "cancelled");
}

export async function rateOrder(code: string, token: string, rating: 1 | -1, comment: string | null): Promise<Result> {
  const row = await findByToken(code, token);
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "delivered") return { ok: false, error: "You can rate once the order is delivered" };
  await db().prepare("UPDATE orders SET rating = ?1, rating_comment = ?2 WHERE id = ?3").bind(rating, comment, row.id).run();
  return { ok: true };
}
