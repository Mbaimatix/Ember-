"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatKes, LOCATIONS, MAX_PER_ITEM, OTHER_PLACE, PLACE_MAX, type Location, type Product } from "@/lib/catalog";
import ProductCard from "./ProductCard";
import CheckoutSheet, { type CheckoutDetails } from "./CheckoutSheet";
import Confirmation, { type PlacedOrder } from "./Confirmation";
import { loadBuyer, loadLastOrder, saveBuyer, saveLastOrder, type LastOrder, type SavedBuyer } from "@/lib/buyer-storage";

type Cart = Record<string, number>;
type ShopState = { open: boolean; etaMinutes: number };

/** Keeps every cart line within the live stock and the per-item cap. */
function clampCart(cart: Cart, products: Product[]): Cart {
  const next: Cart = {};
  for (const p of products) {
    const q = Math.min(cart[p.id] ?? 0, p.stock, MAX_PER_ITEM);
    if (q > 0) next[p.id] = q;
  }
  return next;
}

export default function Shop({
  initialProducts,
  initialShop,
  sellerWhatsapp,
}: {
  initialProducts: Product[];
  initialShop: ShopState;
  sellerWhatsapp: string;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [shop, setShop] = useState(initialShop);
  const [buyer, setBuyer] = useState<SavedBuyer | null>(null);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [location, setLocation] = useState<Location | null>(null);
  const [place, setPlace] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // What this phone remembers (read after mount so the server HTML and first render match).
  useEffect(() => {
    const b = loadBuyer();
    setBuyer(b);
    if (b?.location) setLocation((l) => l ?? b.location);
    if (b?.place) setPlace((p) => p || (b.place ?? ""));
    setLastOrder(loadLastOrder());
  }, []);

  const applyProducts = useCallback((next: Product[]) => {
    setProducts(next);
    setCart((c) => {
      const clamped = clampCart(c, next);
      const lost = Object.keys(c).some((id) => (clamped[id] ?? 0) < c[id]);
      if (lost) setNotice("Stock changed, so your cart was adjusted.");
      return clamped;
    });
  }, []);

  // Live stock: poll every 10 s (pauses while the tab is hidden).
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/products", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { products: Product[]; shop?: ShopState };
        if (!stopped) {
          applyProducts(data.products);
          if (data.shop) setShop(data.shop);
        }
      } catch {
        // offline for a moment: keep showing the last known stock
      }
    };
    const id = window.setInterval(tick, 10_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [applyProducts]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const lines = useMemo(
    () => products.filter((p) => (cart[p.id] ?? 0) > 0).map((p) => ({ product: p, qty: cart[p.id] })),
    [products, cart],
  );
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.product.price, 0);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    setError(null);
  }, []);

  async function placeOrder(d: CheckoutDetails) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: lines.map((l) => ({ id: l.product.id, qty: l.qty })),
          location: d.location,
          place: d.location === OTHER_PLACE ? d.place : undefined,
          name: d.name || undefined,
          phone: d.phone || undefined,
          note: d.note || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.products) setProducts(data.products as Product[]);
      if (data.shop) setShop(data.shop as ShopState);
      if (!res.ok) {
        setError(data.error ?? "Could not place the order. Please try again.");
        return;
      }
      const saved = d.remember ? { name: d.name, phone: d.phone, location: d.location, place: d.place } : null;
      saveBuyer(saved);
      setBuyer(saved);
      const last = { code: data.code, token: data.token, at: Date.now(), items: lines.map((l) => ({ id: l.product.id, qty: l.qty })) };
      saveLastOrder(last);
      setLastOrder(last);
      setPlaced({ ...data, name: d.name, phone: d.phone, note: d.note } as PlacedOrder);
      setCart({});
      setSheetOpen(false);
      window.scrollTo({ top: 0 });
    } catch {
      setError("No connection to the shop. Check you're on the same Wi-Fi and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /** Refills the cart with the last order (as far as stock allows) and opens checkout. */
  function orderAgain() {
    if (!lastOrder) return;
    const wanted: Cart = Object.fromEntries(lastOrder.items.map((i) => [i.id, i.qty]));
    const next = clampCart(wanted, products);
    setPlaced(null);
    setCart(next);
    const short = lastOrder.items.some((i) => (next[i.id] ?? 0) < i.qty);
    if (Object.keys(next).length === 0) setNotice("Those items are sold out right now.");
    else {
      if (short) setNotice("Some items are low, so your cart has what's left.");
      if (shop.open) setSheetOpen(true);
    }
    window.scrollTo({ top: 0 });
  }

  function trackLast() {
    if (!lastOrder) return;
    setPlaced({
      code: lastOrder.code,
      token: lastOrder.token,
      total: 0,
      location: "",
      lines: [],
      name: "",
      phone: "",
      note: "",
      etaMinutes: shop.etaMinutes,
    });
    window.scrollTo({ top: 0 });
  }

  if (placed) {
    return (
      <Confirmation
        key={placed.code}
        order={placed}
        sellerWhatsapp={sellerWhatsapp}
        onOrderAnother={() => setPlaced(null)}
        onOrderAgain={orderAgain}
      />
    );
  }

  return (
    <>
      <header className="sticky top-[var(--banner-h)] z-40 border-b border-[#2a2624]/70 bg-[#0b0a0a]/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div>
            <p className="wordmark text-[28px] leading-none sm:text-4xl">EMBER</p>
            <p className="mt-1 text-xs font-medium tracking-wide text-ash-300">
              Delivered on campus{shop.open ? ` · about ${shop.etaMinutes} min` : " · closed now"}
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost gap-2 !rounded-full !px-4 text-sm"
            onClick={() => count > 0 && shop.open && setSheetOpen(true)}
            aria-disabled={count === 0}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 7h12l-1 13H7L6 7Z" />
              <path d="M9 7a3 3 0 0 1 6 0" />
            </svg>
            <span className="sr-only">Cart: </span>
            <span className="tabular-nums">{count}</span>
            <span className="sr-only"> items, </span>
            <span className="text-ash-300" aria-hidden="true">·</span>
            <span className="tabular-nums text-ember-300">{formatKes(total)}</span>
            {count > 0 && <span className="sr-only">. Review order</span>}
          </button>
        </div>
      </header>

      <main className={`mx-auto max-w-6xl px-4 pt-5 sm:px-6 ${count > 0 ? "pb-32" : "pb-10"}`}>
        <h1 className="sr-only">Ember campus delivery (demo preview)</h1>

        {!shop.open && (
          <p className="glass glass-solid mb-4 border border-[#b3200e] p-4 text-sm text-ash-100" role="status">
            <strong>We&apos;re closed right now.</strong> You can look around, but ordering is paused until the seller opens again.
          </p>
        )}

        {lastOrder && (
          <section className="glass mb-4 flex flex-wrap items-center justify-between gap-3 p-4" aria-labelledby="last-order-h">
            <div>
              <h2 id="last-order-h" className="text-sm font-semibold text-ash-100">
                Your last order
              </h2>
              <p className="wordmark text-xl tabular-nums">{lastOrder.code}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-lava !min-h-11 text-sm" onClick={trackLast}>
                Track it
              </button>
              <button type="button" className="btn-ghost text-sm" onClick={orderAgain}>
                Order again
              </button>
            </div>
          </section>
        )}

        <section className="glass p-4" aria-labelledby="deliver-to">
          <h2 id="deliver-to" className="heading text-base font-semibold">
            Deliver to
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-labelledby="deliver-to">
            {LOCATIONS.map((loc) => (
              <label key={loc} className={loc === OTHER_PLACE ? "col-span-2 block sm:col-span-4" : "block"}>
                <input
                  type="radio"
                  name="location"
                  value={loc}
                  className="sr-only"
                  checked={location === loc}
                  onChange={() => setLocation(loc)}
                />
                <span className="chip">{loc}</span>
              </label>
            ))}
          </div>
          {location === OTHER_PLACE && (
            <div className="mt-3">
              <label htmlFor="other-place" className="mb-1.5 block text-sm font-semibold text-ash-100">
                Where exactly are you?
              </label>
              <input
                id="other-place"
                className="field"
                value={place}
                maxLength={PLACE_MAX}
                autoComplete="off"
                placeholder="e.g. Hostel B, room 12"
                onChange={(e) => setPlace(e.target.value)}
              />
            </div>
          )}
          {!location && <p className="mt-2.5 text-xs text-ash-300">Pick a delivery point before ordering.</p>}
        </section>

        <section aria-label="Products" className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {products.map((p, i) => (
            <ProductCard
              key={p.id}
              product={p}
              qty={cart[p.id] ?? 0}
              priority={i < 2}
              onChange={(q) => setCart((c) => ({ ...c, [p.id]: q }))}
            />
          ))}
        </section>

        <aside
          className="mt-6 rounded-xl border-2 border-white bg-black px-4 py-4 text-center text-base font-bold leading-snug text-white"
          role="note"
          aria-label="Health warning"
        >
          Smoking kills. Tobacco causes cancer, heart disease and lung disease.
        </aside>
      </main>

      <p className="sr-only" role="status" aria-live="polite">
        {notice ?? ""}
      </p>
      {notice && (
        <div className="fixed inset-x-0 top-[calc(var(--banner-h)+76px)] z-50 flex justify-center px-4" aria-hidden="true">
          <p className="glass glass-solid px-4 py-2 text-sm text-ash-100">{notice}</p>
        </div>
      )}

      {count > 0 && !sheetOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="glass glass-solid mx-auto flex max-w-2xl items-center justify-between gap-3 py-2.5 pl-5 pr-2.5">
            <div className="leading-tight">
              <p className="text-sm text-ash-300">
                <span className="tabular-nums">{count}</span> {count === 1 ? "item" : "items"}
              </p>
              <p className="text-lg font-semibold tabular-nums text-ember-300">{formatKes(total)}</p>
            </div>
            <button type="button" className="btn-lava px-6 text-base" disabled={!shop.open} onClick={() => setSheetOpen(true)}>
              {shop.open ? "Review order" : "Shop closed"}
            </button>
          </div>
        </div>
      )}

      {sheetOpen && (
        <CheckoutSheet
          lines={lines}
          location={location}
          onLocationChange={setLocation}
          place={place}
          onPlaceChange={setPlace}
          onClose={closeSheet}
          onSubmit={placeOrder}
          submitting={submitting}
          error={error}
          initialName={buyer?.name}
          initialPhone={buyer?.phone}
        />
      )}
    </>
  );
}
