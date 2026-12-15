import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { db } from "./db";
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

/**
 * Creates an order and decrements stock inside ONE transaction.
 * Prices come from the DB, never from the client. If any line wants more than is left,
 * the whole order is rejected and nothing changes.
 */
export function createOrder(input: OrderInput): CreatedOrder {
  const conn = db();
  const getProduct = conn.prepare("SELECT id, name, price, stock FROM products WHERE id = ?");
  const decrement = conn.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?");
  const insOrder = conn.prepare(
    `INSERT INTO orders (code, created_at, location, customer_name, customer_phone, note, total, status, token)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
  );
  const insItem = conn.prepare("INSERT INTO order_items (order_id, product_id, qty, unit_price) VALUES (?, ?, ?, ?)");
  const codeTaken = conn.prepare("SELECT 1 FROM orders WHERE code = ?");

  const tx = conn.transaction((): CreatedOrder => {
    const lines: CreatedOrder["lines"] = [];
    const lowStock: CreatedOrder["lowStock"] = [];
    for (const item of input.items) {
      const p = getProduct.get(item.id) as { id: string; name: string; price: number; stock: number } | undefined;
      if (!p) throw new StockError("One of the items is no longer available. Refresh and try again.");
      if (p.stock < item.qty) {
        throw new StockError(p.stock === 0 ? `${p.name} is sold out` : `Only ${p.stock} ${p.name} left`);
      }
      const r = decrement.run(item.qty, p.id, item.qty);
      if (r.changes !== 1) throw new StockError(`Only ${p.stock} ${p.name} left`);
      lines.push({ id: p.id, name: p.name, qty: item.qty, unitPrice: p.price });
      const left = p.stock - item.qty;
      if ((p.stock > LOW_STOCK && left <= LOW_STOCK) || (p.stock > 0 && left === 0)) lowStock.push({ name: p.name, stock: left });
    }
    const total = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
    let code = makeCode();
    while (codeTaken.get(code)) code = makeCode();
    const createdAt = new Date().toISOString();
    const token = crypto.randomBytes(16).toString("hex");
    const where = placeLabel(input.location, input.place);
    const res = insOrder.run(code, createdAt, where, input.name, input.phone, input.note, total, token);
    const id = Number(res.lastInsertRowid);
    for (const l of lines) insItem.run(id, l.id, l.qty, l.unitPrice);
    return { id, code, total, location: where, name: input.name, phone: input.phone, note: input.note, createdAt, lines, token, lowStock };
  });
  // IMMEDIATE takes the write lock up front so two orders can't both read the same stock.
  return tx.immediate();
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
export function listOrders(view: "active" | "removed" = "active", limit = 100): AdminOrder[] {
  const where = view === "removed" ? "o.status = 'delivered' AND o.hidden = 1" : "o.status != 'cancelled' AND o.hidden = 0";
  const conn = db();
  const orders = conn
    .prepare(
      `SELECT o.id, o.code, o.created_at AS createdAt, o.location, o.customer_name AS name, o.customer_phone AS phone,
              o.note, o.total, o.status, o.paid, o.rating, o.rating_comment AS ratingComment,
              CASE WHEN o.customer_phone IS NULL THEN 0 ELSE
                (SELECT COUNT(*) FROM orders p WHERE p.customer_phone = o.customer_phone AND p.id < o.id AND p.status != 'cancelled')
              END AS prevOrders
       FROM orders o WHERE ${where} ORDER BY o.id DESC LIMIT ?`,
    )
    .all(limit)
    .map((r) => ({ ...(r as object), paid: !!(r as { paid: number }).paid })) as Omit<AdminOrder, "items">[];
  if (orders.length === 0) return [];
  const items = conn
    .prepare(
      `SELECT oi.order_id AS orderId, oi.product_id AS productId, p.name, oi.qty, oi.unit_price AS unitPrice
       FROM order_items oi JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id IN (${orders.map(() => "?").join(",")})`,
    )
    .all(...orders.map((o) => o.id)) as (AdminOrder["items"][number] & { orderId: number })[];
  return orders.map((o) => ({
    ...o,
    items: items
      .filter((i) => i.orderId === o.id)
      .map((i) => ({ productId: i.productId, name: i.name, qty: i.qty, unitPrice: i.unitPrice })),
  }));
}

/** Changes status. Cancelling returns the stock. A cancelled order is final. */
export function setOrderStatus(id: number, status: OrderStatus): { ok: true } | { ok: false; error: string } {
  const conn = db();
  return conn
    .transaction(() => {
      const row = conn.prepare("SELECT status FROM orders WHERE id = ?").get(id) as { status: OrderStatus } | undefined;
      if (!row) return { ok: false as const, error: "Order not found" };
      if (row.status === status) return { ok: true as const };
      if (row.status === "cancelled") return { ok: false as const, error: "This order was cancelled and its stock returned" };
      if (status === "cancelled") {
        const items = conn.prepare("SELECT product_id, qty FROM order_items WHERE order_id = ?").all(id) as {
          product_id: string;
          qty: number;
        }[];
        const restore = conn.prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
        for (const it of items) restore.run(it.qty, it.product_id);
      }
      conn.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, id);
      return { ok: true as const };
    })
    .immediate();
}

/** Removes a delivered order from the admin list. It stays in the database and keeps counting
 *  in today's revenue; only delivered orders can be removed. */
export function hideDeliveredOrder(id: number): { ok: true } | { ok: false; error: string } {
  const conn = db();
  const row = conn.prepare("SELECT status FROM orders WHERE id = ?").get(id) as { status: OrderStatus } | undefined;
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "delivered") return { ok: false, error: "Only delivered orders can be removed" };
  conn.prepare("UPDATE orders SET hidden = 1 WHERE id = ?").run(id);
  return { ok: true };
}

/** Marks an order paid or unpaid. */
export function setOrderPaid(id: number, paid: boolean): { ok: true } | { ok: false; error: string } {
  const r = db().prepare("UPDATE orders SET paid = ? WHERE id = ?").run(paid ? 1 : 0, id);
  return r.changes ? { ok: true } : { ok: false, error: "Order not found" };
}

/** Puts a removed order back on the admin list. */
export function restoreOrder(id: number): { ok: true } | { ok: false; error: string } {
  const r = db().prepare("UPDATE orders SET hidden = 0 WHERE id = ?").run(id);
  return r.changes ? { ok: true } : { ok: false, error: "Order not found" };
}

/** Today's numbers (Nairobi time, UTC+3), ignoring cancelled orders. Removed delivered orders count. */
export function todaySummary() {
  const conn = db();
  const today = "date(o.created_at, '+3 hours') = date('now', '+3 hours') AND o.status != 'cancelled'";
  const totals = conn
    .prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue,
              COALESCE(SUM(CASE WHEN paid = 1 THEN total END), 0) AS collected
       FROM orders o WHERE ${today}`,
    )
    .get() as { orders: number; revenue: number; collected: number };
  const perProduct = conn
    .prepare(
      `SELECT p.id, p.name, COALESCE(SUM(CASE WHEN ${today} THEN oi.qty END), 0) AS sticks
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id
       GROUP BY p.id ORDER BY p.sort`,
    )
    .all() as { id: string; name: string; sticks: number }[];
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

function findByToken(code: string, token: string) {
  const row = db()
    .prepare("SELECT id, code, status, created_at AS createdAt, location, total, rating, token FROM orders WHERE code = ?")
    .get(code) as
    | { id: number; code: string; status: OrderStatus; createdAt: string; location: string; total: number; rating: 1 | -1 | null; token: string | null }
    | undefined;
  if (!row || !row.token || token.length !== row.token.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(token), Buffer.from(row.token))) return null;
  return row;
}

export function trackOrder(code: string, token: string): TrackedOrder | null {
  const row = findByToken(code, token);
  if (!row) return null;
  const lines = db()
    .prepare(
      `SELECT oi.product_id AS id, p.name, oi.qty, oi.unit_price AS unitPrice
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`,
    )
    .all(row.id) as TrackedOrder["lines"];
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

export function buyerCancel(code: string, token: string): { ok: true } | { ok: false; error: string } {
  const row = findByToken(code, token);
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "new") return { ok: false, error: "The seller has already picked up this order" };
  if (Date.now() - Date.parse(row.createdAt) > SELF_CANCEL_MS) return { ok: false, error: "The 2-minute cancel window has passed" };
  return setOrderStatus(row.id, "cancelled");
}

export function rateOrder(code: string, token: string, rating: 1 | -1, comment: string | null): { ok: true } | { ok: false; error: string } {
  const row = findByToken(code, token);
  if (!row) return { ok: false, error: "Order not found" };
  if (row.status !== "delivered") return { ok: false, error: "You can rate once the order is delivered" };
  db().prepare("UPDATE orders SET rating = ?, rating_comment = ? WHERE id = ?").run(rating, comment, row.id);
  return { ok: true };
}
