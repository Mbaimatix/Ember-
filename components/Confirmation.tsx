"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatKes, type OrderStatus } from "@/lib/catalog";

/** What the shop knows about an order the moment it is placed (or reopened from this phone). */
export type PlacedOrder = {
  code: string;
  token: string;
  total: number;
  location: string;
  lines: { id: string; name: string; qty: number; unitPrice: number }[];
  name: string;
  phone: string;
  note: string;
  etaMinutes: number;
};

type Tracked = {
  code: string;
  status: OrderStatus;
  createdAt: string;
  location: string;
  total: number;
  lines: PlacedOrder["lines"];
  rating: 1 | -1 | null;
  canCancelUntil: string | null;
};

const STEPS: { status: OrderStatus; label: string; hint: string }[] = [
  { status: "new", label: "Order received", hint: "The seller has your order." },
  { status: "on_the_way", label: "On the way", hint: "Your order is coming to you." },
  { status: "delivered", label: "Delivered", hint: "Enjoy, and thanks for ordering." },
];

function whatsappText(o: PlacedOrder, lines: PlacedOrder["lines"], total: number, location: string) {
  return [
    `Hi, I just placed order ${o.code} on Ember:`,
    ...lines.map((l) => `• ${l.qty} x ${l.name} (KES ${l.qty * l.unitPrice})`),
    `Total: KES ${total}`,
    `Deliver to: ${location}`,
    o.name ? `Name: ${o.name}` : null,
    o.phone ? `Phone: ${o.phone}` : null,
    o.note ? `Note: ${o.note}` : null,
    "I'll pay on delivery.",
  ]
    .filter(Boolean)
    .join("\n");
}

export default function Confirmation({
  order,
  sellerWhatsapp,
  onOrderAnother,
  onOrderAgain,
}: {
  order: PlacedOrder;
  sellerWhatsapp: string;
  onOrderAnother: () => void;
  onOrderAgain: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [tracked, setTracked] = useState<Tracked | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [rated, setRated] = useState(false);

  useEffect(() => headingRef.current?.focus(), []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${order.code}?t=${encodeURIComponent(order.token)}`, { cache: "no-store" });
      if (res.ok) setTracked(((await res.json()) as { order: Tracked }).order);
    } catch {
      // offline for a moment: keep the last status
    }
  }, [order.code, order.token]);

  // Live status: every 5 s while the page is visible.
  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (!document.hidden) void refresh();
    }, 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(tick);
    };
  }, [refresh]);

  async function act(body: object) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/orders/${order.code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: order.token, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMessage(data.error ?? "That didn't work. Please try again.");
      if (data.order) setTracked(data.order as Tracked);
      return res.ok;
    } catch {
      setMessage("No connection to the shop. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const lines = tracked?.lines ?? order.lines;
  const total = tracked?.total ?? order.total;
  const location = tracked?.location ?? order.location;
  const status = tracked?.status ?? "new";
  const stepIndex = STEPS.findIndex((s) => s.status === status);
  const cancelLeft = tracked?.canCancelUntil ? Math.max(0, Math.ceil((Date.parse(tracked.canCancelUntil) - now) / 1000)) : 0;
  const waHref = `https://wa.me/${sellerWhatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(whatsappText(order, lines, total, location))}`;

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-var(--banner-h))] max-w-lg items-center px-4 py-8">
      <section className="glass glass-solid w-full p-6 text-center sm:p-8" aria-labelledby="conf-title">
        <h1 id="conf-title" ref={headingRef} tabIndex={-1} className="heading text-lg font-semibold outline-none">
          {status === "cancelled" ? "Order cancelled" : status === "delivered" ? "Order delivered" : "Order placed"}
        </h1>
        <p className="mt-1 text-sm text-ash-300">
          {status === "cancelled"
            ? "Nothing to pay. The sticks went back on sale."
            : status === "delivered"
              ? "Thanks for ordering"
              : "Quote this code when the seller arrives"}
        </p>
        <p className="wordmark mt-4 select-all text-4xl tabular-nums sm:text-5xl" aria-label={`Order code ${order.code.split("").join(" ")}`}>
          {order.code}
        </p>

        {status !== "cancelled" && (
          <>
            <ol className="mt-6 grid grid-cols-3 gap-2 text-left" aria-label="Order progress">
              {STEPS.map((s, i) => {
                const done = i <= stepIndex;
                return (
                  <li key={s.status} aria-current={i === stepIndex ? "step" : undefined}>
                    <span className={`block h-1.5 rounded-full ${done ? "bg-[#ff7a2e]" : "bg-[#3a3330]"}`} aria-hidden="true" />
                    <span className={`mt-2 block text-xs font-semibold ${done ? "text-ash-100" : "text-ash-300"}`}>
                      {s.label}
                      {i === stepIndex && <span className="sr-only"> (current)</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-sm text-ash-100" role="status" aria-live="polite">
              {STEPS[stepIndex]?.hint}
              {status !== "delivered" && ` Usually about ${order.etaMinutes} min.`}
            </p>
          </>
        )}

        {!tracked && lines.length === 0 ? (
          <p className="mt-6 text-sm text-ash-300">Loading your order…</p>
        ) : (
        <ul className="mt-6 divide-y divide-[#2a2624] rounded-2xl border border-[#2a2624] bg-black/30 text-left">
          {lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 px-4 py-3 text-ash-100">
              <span>
                {l.qty} × {l.name}
              </span>
              <span className="tabular-nums">{formatKes(l.qty * l.unitPrice)}</span>
            </li>
          ))}
          <li className="flex justify-between px-4 py-3 font-semibold">
            <span className="text-ash-100">Total</span>
            <span className="tabular-nums text-ember-300">{formatKes(total)}</span>
          </li>
        </ul>
        )}

        {status !== "cancelled" && (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-left text-sm">
            <dt className="text-ash-300">Deliver to</dt>
            <dd className="font-semibold text-ash-100">{location}</dd>
            <dt className="text-ash-300">Payment</dt>
            <dd className="font-semibold text-ash-100">Pay on delivery (cash or M-Pesa)</dd>
          </dl>
        )}

        {message && (
          <p className="mt-4 rounded-xl border border-[#b3200e] bg-[#b3200e]/20 px-4 py-3 text-sm text-ash-100" role="alert">
            {message}
          </p>
        )}

        {status === "delivered" && tracked && (
          <div className="mt-6 rounded-2xl border border-[#2a2624] bg-black/30 p-4 text-left">
            {tracked.rating !== null || rated ? (
              <p className="text-sm text-ash-100" role="status">
                Thanks for rating your delivery.
              </p>
            ) : (
              <form
                onSubmit={(e) => e.preventDefault()}
                aria-labelledby="rate-h"
              >
                <h2 id="rate-h" className="text-sm font-semibold text-ash-100">
                  How was your delivery?
                </h2>
                <label htmlFor="rate-comment" className="mt-3 block text-xs text-ash-300">
                  Anything to add? (optional)
                </label>
                <input
                  id="rate-comment"
                  className="field mt-1"
                  maxLength={200}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {([
                    [1, "Good"],
                    [-1, "Not good"],
                  ] as const).map(([r, label]) => (
                    <button
                      key={r}
                      type="button"
                      className={`${r === 1 ? "btn-lava" : "btn-ghost"} text-sm`}
                      disabled={busy}
                      onClick={async () => {
                        if (await act({ action: "rate", rating: r, comment: comment || undefined })) setRated(true);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </form>
            )}
          </div>
        )}

        {status !== "cancelled" && (
          <a href={waHref} target="_blank" rel="noopener noreferrer" className="btn-lava mt-6 w-full text-base">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
            </svg>
            Also send on WhatsApp
          </a>
        )}

        {cancelLeft > 0 && status === "new" && (
          <button
            type="button"
            className="btn-ghost mt-3 w-full text-sm !border-[#b3200e] hover:!bg-[#b3200e]/25"
            disabled={busy}
            onClick={async () => {
              if (window.confirm(`Cancel order ${order.code}?`)) await act({ action: "cancel" });
            }}
          >
            Cancel order ({Math.floor(cancelLeft / 60)}:{String(cancelLeft % 60).padStart(2, "0")} left)
          </button>
        )}

        <div className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2">
          <button type="button" onClick={onOrderAgain} className="text-sm font-medium text-ember-300 underline underline-offset-4">
            Order the same again
          </button>
          <button type="button" onClick={onOrderAnother} className="text-sm font-medium text-ember-300 underline underline-offset-4">
            Back to the shop
          </button>
        </div>
      </section>
    </main>
  );
}
