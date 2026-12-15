"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatKes, LOCATIONS, LOW_STOCK, OTHER_PLACE, type OrderStatus, type Product } from "@/lib/catalog";

type AdminOrder = {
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
  prevOrders: number;
  items: { productId: string; name: string; qty: number; unitPrice: number }[];
};
type Summary = {
  orders: number;
  revenue: number;
  collected: number;
  owed: number;
  perProduct: { id: string; name: string; sticks: number }[];
};
type Shop = { open: boolean; etaMinutes: number };
type Data = { orders: AdminOrder[]; removed: AdminOrder[]; products: Product[]; summary: Summary; shop: Shop };

const ETA_CHOICES = [10, 15, 20, 30, 45, 60];
function ordinal(n: number) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  on_the_way: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const STATUS_STYLE: Record<OrderStatus, string> = {
  new: "border-[#ff7a2e] text-[#ffb45c] bg-[#ff5a1f]/15",
  on_the_way: "border-[#ffb45c] text-[#ffd9a8] bg-[#ffb45c]/10",
  delivered: "border-[#5d8f5a] text-[#b9e3b4] bg-[#5d8f5a]/15",
  cancelled: "border-[#5a514c] text-[#c9c2bc] bg-black/30",
};

const timeFmt = new Intl.DateTimeFormat("en-KE", {
  hour: "2-digit",
  minute: "2-digit",
  day: "numeric",
  month: "short",
  timeZone: "Africa/Nairobi",
});

/** Short two-tone chime made with Web Audio, so no sound file is needed. */
function useChime() {
  const ctxRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    const unlock = () => {
      if (!ctxRef.current) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (Ctx) ctxRef.current = new Ctx();
      }
      void ctxRef.current?.resume();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  return useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    [880, 1320].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.3);
    });
  }, []);
}

export default function AdminDashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flashIds, setFlashIds] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "removed">("active");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [placeFilter, setPlaceFilter] = useState<string>("all");
  const seen = useRef<Set<number> | null>(null);
  const chime = useChime();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as Data;
      const ids = new Set(next.orders.map((o) => o.id));
      if (seen.current) {
        const fresh = next.orders.filter((o) => !seen.current!.has(o.id) && o.status === "new").map((o) => o.id);
        if (fresh.length) {
          chime();
          setFlashIds(new Set(fresh));
          window.setTimeout(() => setFlashIds(new Set()), 1800);
        }
      }
      // Remember restored orders too, so bringing one back doesn't chime.
      next.removed.forEach((o) => ids.add(o.id));
      seen.current = new Set([...(seen.current ?? []), ...ids]);
      setData(next);
      setError(null);
    } catch {
      setError("Can't reach the server. Retrying…");
    }
  }, [chime]);

  useEffect(() => {
    void load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, [load]);

  async function send(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Could not save that change");
    return res;
  }

  async function orderAction(o: AdminOrder, method: "PATCH" | "DELETE", body?: unknown, dropFrom?: "orders" | "removed") {
    setBusy(`o${o.id}`);
    const res = await send(`/api/admin/orders/${o.id}`, method, body);
    if (res.ok && dropFrom) setData((d) => (d ? { ...d, [dropFrom]: d[dropFrom].filter((x) => x.id !== o.id) } : d));
    setBusy(null);
    void load();
  }

  const setStatus = (o: AdminOrder, status: OrderStatus) => {
    if (status === "cancelled" && !window.confirm(`Cancel ${o.code}? It will be removed from this list and its stock goes back on sale.`)) return;
    void orderAction(o, "PATCH", { status }, status === "cancelled" ? "orders" : undefined);
  };
  const removeOrder = (o: AdminOrder) => {
    if (!window.confirm(`Remove ${o.code} from this list? It still counts in today's revenue. You can bring it back from the Removed tab.`)) return;
    void orderAction(o, "DELETE", undefined, "orders");
  };
  const restoreOrder = (o: AdminOrder) => void orderAction(o, "PATCH", { hidden: false }, "removed");
  const togglePaid = (o: AdminOrder) => {
    setData((d) => d && { ...d, orders: d.orders.map((x) => (x.id === o.id ? { ...x, paid: !o.paid } : x)) });
    void orderAction(o, "PATCH", { paid: !o.paid });
  };

  async function saveShop(patch: Partial<Shop>) {
    setBusy("shop");
    const res = await send("/api/admin/settings", "PATCH", patch);
    if (res.ok) {
      const { shop } = (await res.json()) as { shop: Shop };
      setData((d) => d && { ...d, shop });
    }
    setBusy(null);
  }

  async function patchStock(id: string, body: { stock: number } | { delta: number }) {
    setBusy(`p${id}`);
    const res = await fetch(`/api/admin/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const { stock } = (await res.json()) as { stock: number };
      setData((d) => d && { ...d, products: d.products.map((p) => (p.id === id ? { ...p, stock } : p)) });
    } else {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save stock");
    }
    setBusy(null);
  }

  const list = !data ? [] : tab === "removed" ? data.removed : data.orders;
  const q = query.trim().toLowerCase().replace(/^\+/, "");
  const shown = list.filter(
    (o) =>
      (tab === "removed" || statusFilter === "all" || o.status === statusFilter) &&
      (placeFilter === "all" || o.location === placeFilter || (placeFilter === OTHER_PLACE && o.location.startsWith(`${OTHER_PLACE}:`))) &&
      (!q || [o.code, o.name ?? "", o.phone ?? "", o.location, o.note ?? ""].some((f) => f.toLowerCase().includes(q))),
  );
  const filtering = !!q || placeFilter !== "all" || (tab === "active" && statusFilter !== "all");

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 pt-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div>
          <p className="wordmark text-2xl leading-none sm:text-3xl">EMBER</p>
          <h1 className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-ash-300">Seller admin</h1>
        </div>
        <nav aria-label="Admin" className="flex flex-wrap items-center gap-2">
          <Link href="/admin" aria-current="page" className="btn-lava !min-h-11 text-sm">
            Orders
          </Link>
          <Link href="/admin/analytics" className="btn-ghost text-sm">
            Analytics
          </Link>
          <a href="/api/admin/export" download className="btn-ghost text-sm">
            Download CSV
          </a>
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={async () => {
              await fetch("/api/admin/login", { method: "DELETE" });
              window.location.reload();
            }}
          >
            Lock
          </button>
        </nav>
      </header>

      <p className="sr-only" role="status" aria-live="polite">
        {error ?? ""}
      </p>
      {error && (
        <p className="mb-4 rounded-xl border border-[#b3200e] bg-[#b3200e]/25 px-4 py-2.5 text-sm text-ash-100" aria-hidden="true">
          {error}
        </p>
      )}

      {!data ? (
        <p className="glass glass-solid p-6 text-ash-100">Loading orders…</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <section aria-labelledby="orders-h" className="min-w-0">
            <div className="mb-3 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 id="orders-h" className="heading text-lg font-semibold">
                Orders
              </h2>
              <p className="text-xs text-ash-300">Updates every 5 s · tap the page once to enable sound</p>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Which orders">
              {(["active", "removed"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tab === t}
                  className={`${tab === t ? "btn-lava !min-h-11" : "btn-ghost"} text-sm`}
                  onClick={() => setTab(t)}
                >
                  {t === "active" ? `Active (${data.orders.length})` : `Removed (${data.removed.length})`}
                </button>
              ))}
            </div>

            <div className="glass glass-solid mb-3 grid gap-2 p-3 sm:grid-cols-[1fr_auto_auto]">
              <label className="sr-only" htmlFor="order-search">
                Search orders
              </label>
              <input
                id="order-search"
                type="search"
                className="field !min-h-11"
                placeholder="Search code, name, phone or note"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <label className="sr-only" htmlFor="status-filter">
                Status
              </label>
              <select
                id="status-filter"
                className="field !min-h-11"
                value={statusFilter}
                disabled={tab === "removed"}
                onChange={(e) => setStatusFilter(e.target.value as "all" | OrderStatus)}
              >
                <option value="all">All statuses</option>
                <option value="new">New</option>
                <option value="on_the_way">On the way</option>
                <option value="delivered">Delivered</option>
              </select>
              <label className="sr-only" htmlFor="place-filter">
                Delivery point
              </label>
              <select id="place-filter" className="field !min-h-11" value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)}>
                <option value="all">All places</option>
                {LOCATIONS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            {shown.length === 0 ? (
              <p className="glass glass-solid p-6 text-ash-100">
                {filtering
                  ? "No orders match. Clear the search or filters."
                  : tab === "removed"
                    ? "No removed orders. Delivered orders you remove appear here."
                    : "No orders yet. New ones appear here with a chime."}
              </p>
            ) : (
              <ul className="space-y-3">
                {shown.map((o) => (
                  <li key={o.id} className={`glass glass-solid p-4 ${flashIds.has(o.id) ? "flash-lava" : ""}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-lg font-bold tracking-wider text-ash-100">{o.code}</p>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[o.status]}`}>
                          {STATUS_LABEL[o.status]}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            o.paid ? "border-[#5d8f5a] bg-[#5d8f5a]/15 text-[#b9e3b4]" : "border-[#5a514c] bg-black/30 text-[#c9c2bc]"
                          }`}
                        >
                          {o.paid ? "Paid" : "Not paid"}
                        </span>
                        {o.prevOrders > 0 && (
                          <span className="rounded-full border border-[#ffb45c] bg-[#ffb45c]/10 px-2.5 py-0.5 text-xs font-semibold text-[#ffd9a8]">
                            Regular · {ordinal(o.prevOrders + 1)} order
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-ash-300">
                        <time dateTime={o.createdAt}>{timeFmt.format(new Date(o.createdAt))}</time>
                      </p>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
                      <div className="space-y-1 text-sm">
                        <p className="text-ash-100">
                          <span className="text-ash-300">To </span>
                          <strong>{o.location}</strong>
                        </p>
                        <ul className="text-ash-100">
                          {o.items.map((it) => (
                            <li key={it.productId}>
                              {it.qty} × {it.name}
                            </li>
                          ))}
                        </ul>
                        {(o.name || o.phone) && (
                          <p className="text-ash-100">
                            {o.name ?? "Buyer"}
                            {o.phone && (
                              <>
                                {" · "}
                                <a className="font-semibold text-ember-300 underline underline-offset-2" href={`tel:+${o.phone}`}>
                                  +{o.phone}
                                </a>
                              </>
                            )}
                          </p>
                        )}
                        {o.note && <p className="italic text-ash-300">“{o.note}”</p>}
                        {o.rating !== null && (
                          <p className="text-ash-100">
                            <span className={o.rating === 1 ? "text-[#b9e3b4]" : "text-[#ff9b8a]"}>
                              {o.rating === 1 ? "Buyer rated it good" : "Buyer rated it bad"}
                            </span>
                            {o.ratingComment && <span className="italic text-ash-300"> · “{o.ratingComment}”</span>}
                          </p>
                        )}
                      </div>
                      <p className="text-xl font-semibold tabular-nums text-ember-300 sm:text-right">{formatKes(o.total)}</p>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {tab === "removed" ? (
                        <button type="button" className="btn-ghost text-sm" disabled={busy === `o${o.id}`} onClick={() => restoreOrder(o)}>
                          Restore
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn-ghost text-sm"
                            disabled={busy === `o${o.id}` || o.status === "on_the_way" || o.status === "delivered"}
                            onClick={() => setStatus(o, "on_the_way")}
                          >
                            On the way
                          </button>
                          <button
                            type="button"
                            className="btn-lava !min-h-11 text-sm"
                            disabled={busy === `o${o.id}` || o.status === "delivered"}
                            onClick={() => setStatus(o, "delivered")}
                          >
                            Delivered
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-sm"
                            aria-pressed={o.paid}
                            disabled={busy === `o${o.id}`}
                            onClick={() => togglePaid(o)}
                          >
                            {o.paid ? "Paid ✓" : "Mark paid"}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-sm !border-[#b3200e] hover:!bg-[#b3200e]/25"
                            disabled={busy === `o${o.id}`}
                            onClick={() => setStatus(o, "cancelled")}
                          >
                            Cancel
                          </button>
                          {o.status === "delivered" && (
                            <button type="button" className="btn-ghost text-sm" disabled={busy === `o${o.id}`} onClick={() => removeOrder(o)}>
                              Remove
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-5">
            <section aria-labelledby="shop-h" className="glass glass-solid p-5">
              <h2 id="shop-h" className="heading text-lg font-semibold">
                Shop
              </h2>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-sm text-ash-100">
                  Taking orders:{" "}
                  <strong className={data.shop.open ? "text-[#b9e3b4]" : "text-[#ff9b8a]"}>{data.shop.open ? "Open" : "Closed"}</strong>
                </p>
                <button
                  type="button"
                  className={`${data.shop.open ? "btn-ghost" : "btn-lava !min-h-11"} text-sm`}
                  disabled={busy === "shop"}
                  onClick={() => saveShop({ open: !data.shop.open })}
                >
                  {data.shop.open ? "Close shop" : "Open shop"}
                </button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <label htmlFor="eta" className="text-sm text-ash-100">
                  Delivery time shown to buyers
                </label>
                <select
                  id="eta"
                  className="field !min-h-11 w-28"
                  value={data.shop.etaMinutes}
                  disabled={busy === "shop"}
                  onChange={(e) => saveShop({ etaMinutes: Number(e.target.value) })}
                >
                  {[...new Set([...ETA_CHOICES, data.shop.etaMinutes])].sort((a, b) => a - b).map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section aria-labelledby="today-h" className="glass glass-solid p-5">
              <h2 id="today-h" className="heading text-lg font-semibold">
                Today
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#2a2624] bg-black/30 p-3">
                  <dt className="text-xs text-ash-300">Orders</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-ash-100">{data.summary.orders}</dd>
                </div>
                <div className="rounded-xl border border-[#2a2624] bg-black/30 p-3">
                  <dt className="text-xs text-ash-300">Revenue</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-ember-300">{formatKes(data.summary.revenue)}</dd>
                </div>
                <div className="rounded-xl border border-[#2a2624] bg-black/30 p-3">
                  <dt className="text-xs text-ash-300">Collected</dt>
                  <dd className="text-lg font-semibold tabular-nums text-ash-100">{formatKes(data.summary.collected)}</dd>
                </div>
                <div className="rounded-xl border border-[#2a2624] bg-black/30 p-3">
                  <dt className="text-xs text-ash-300">Still owed</dt>
                  <dd className="text-lg font-semibold tabular-nums text-ash-100">{formatKes(data.summary.owed)}</dd>
                </div>
              </dl>
              <table className="mt-4 w-full text-sm">
                <caption className="sr-only">Sticks sold today per product</caption>
                <thead>
                  <tr className="text-left text-xs text-ash-300">
                    <th scope="col" className="pb-1 font-medium">
                      Product
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium">
                      Sticks sold
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.summary.perProduct.map((p) => (
                    <tr key={p.id} className="border-t border-[#2a2624]">
                      <td className="py-1.5 text-ash-100">{p.name}</td>
                      <td className="py-1.5 text-right tabular-nums text-ash-100">{p.sticks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-ash-300">Cancelled orders are not counted. Removed delivered orders still are.</p>
              <Link href="/admin/analytics" className="mt-3 inline-block text-sm font-semibold text-ember-300 underline underline-offset-2">
                See full analytics
              </Link>
            </section>

            <section aria-labelledby="stock-h" className="glass glass-solid p-5">
              <h2 id="stock-h" className="heading text-lg font-semibold">
                Stock
              </h2>
              <ul className="mt-3 space-y-3">
                {data.products.map((p) => (
                  <StockRow key={p.id} product={p} busy={busy === `p${p.id}`} onPatch={(b) => patchStock(p.id, b)} />
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function StockRow({
  product,
  busy,
  onPatch,
}: {
  product: Product;
  busy: boolean;
  onPatch: (b: { stock: number } | { delta: number }) => void;
}) {
  const [value, setValue] = useState("");
  const low = product.stock <= LOW_STOCK;
  const inputId = `set-${product.id}`;
  const submit = () => {
    const n = Number(value);
    if (value === "" || !Number.isInteger(n) || n < 0 || n > 9999) return;
    onPatch({ stock: n });
    setValue("");
  };
  return (
    <li className="rounded-xl border border-[#2a2624] bg-black/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ash-100">{product.name}</p>
        <p className={`text-sm font-semibold tabular-nums ${low ? "text-lava-400" : "text-ash-100"}`} aria-live="polite">
          {product.stock} left
        </p>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          className="btn-ghost h-10 w-10 !min-h-10 !px-0"
          aria-label={`One less ${product.name}`}
          disabled={busy || product.stock === 0}
          onClick={() => onPatch({ delta: -1 })}
        >
          −
        </button>
        <button
          type="button"
          className="btn-ghost h-10 w-10 !min-h-10 !px-0"
          aria-label={`One more ${product.name}`}
          disabled={busy}
          onClick={() => onPatch({ delta: 1 })}
        >
          +
        </button>
        <form
          className="ml-auto flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor={inputId} className="text-xs text-ash-300">
            Set to
          </label>
          <input
            id={inputId}
            className="field !min-h-10 w-20 !py-1.5 text-center"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
          />
          <button type="submit" className="btn-ghost !min-h-10 text-sm" disabled={busy || value === ""}>
            Save
          </button>
        </form>
      </div>
    </li>
  );
}
