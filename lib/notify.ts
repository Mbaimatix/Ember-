import "server-only";
import { orderSummaryText, type CreatedOrder } from "./orders";
import { siteUrl } from "./lan";

/**
 * Seller alerts. Both run AFTER the order transaction has committed, independently,
 * via Promise.allSettled: a failing alert never blocks or undoes an order.
 */
export async function notifySeller(order: CreatedOrder) {
  const results = await Promise.allSettled([sendNtfy(order), sendCallMeBot(order), sendLowStock(order)]);
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`[notify] ${["ntfy", "callmebot", "low-stock"][i]} failed:`, r.reason);
  });
}

function withTimeout(ms: number) {
  return AbortSignal.timeout(ms);
}

/** 6.1 Push notification to the seller's phone through ntfy.sh (free, no account). */
async function sendNtfy(order: CreatedOrder) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic) {
    console.warn("[notify] NTFY_TOPIC is not set, skipping push");
    return;
  }
  // JSON publishing (POST to the server root) is ntfy's documented equivalent of the
  // Title/Priority/Tags/Click headers, and it keeps non-ASCII characters like "·" intact.
  const res = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic,
      title: `New order ${order.code} · KES ${order.total}`,
      message: orderSummaryText(order),
      priority: 4, // high
      tags: ["fire"],
      click: `${siteUrl()}/admin`,
    }),
    signal: withTimeout(8000),
  });
  if (!res.ok) throw new Error(`ntfy responded ${res.status}: ${await res.text()}`);
}

/**
 * 6.2 B: automatic WhatsApp message through CallMeBot (optional).
 * Skipped silently when CALLMEBOT_APIKEY is empty. See README for how to get a key.
 *
 * TODO(production): the official route is the WhatsApp Business Cloud API (Meta) sending an
 * approved message template from a verified WhatsApp Business account. CallMeBot is a free
 * personal-use gateway and is only suitable for this demo. Not built here on purpose.
 */
async function sendCallMeBot(order: CreatedOrder) {
  const apikey = process.env.CALLMEBOT_APIKEY;
  const phone = process.env.SELLER_WHATSAPP;
  if (!apikey || !phone) return;
  const url =
    `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}` +
    `&text=${encodeURIComponent(orderSummaryText(order))}&apikey=${encodeURIComponent(apikey)}`;
  const res = await fetch(url, { signal: withTimeout(10000) });
  if (!res.ok) throw new Error(`CallMeBot responded ${res.status}`);
}

/** Push when an order takes a product down to the low-stock line (5) or sells it out. */
async function sendLowStock(order: CreatedOrder) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic || order.lowStock.length === 0) return;
  const soldOut = order.lowStock.filter((p) => p.stock === 0);
  const res = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic,
      title: soldOut.length ? `Sold out: ${soldOut.map((p) => p.name).join(", ")}` : "Running low on stock",
      message: order.lowStock.map((p) => (p.stock === 0 ? `${p.name}: sold out` : `${p.name}: only ${p.stock} left`)).join("\n") + "\nRestock from the admin page.",
      priority: soldOut.length ? 4 : 3,
      tags: ["warning"],
      click: `${siteUrl()}/admin`,
    }),
    signal: withTimeout(8000),
  });
  if (!res.ok) throw new Error(`ntfy responded ${res.status}: ${await res.text()}`);
}
