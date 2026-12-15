"use client";

import Image from "next/image";
import { formatKes, LOW_STOCK, MAX_PER_ITEM, START_STOCK, type Product } from "@/lib/catalog";

type Props = {
  product: Product;
  qty: number;
  onChange: (qty: number) => void;
  priority?: boolean;
};

export default function ProductCard({ product, qty, onChange, priority }: Props) {
  const { stock } = product;
  const soldOut = stock <= 0;
  const low = !soldOut && stock <= LOW_STOCK;
  const max = Math.min(stock, MAX_PER_ITEM);
  const start = Math.max(START_STOCK[product.id] ?? stock, stock, 1);
  const pct = Math.round((stock / start) * 100);
  const labelId = `p-${product.id}`;

  return (
    <article
      className={`product-card glass flex flex-col p-2.5 sm:p-3.5 ${soldOut ? "opacity-60" : ""}`}
      aria-labelledby={labelId}
    >
      <div className="plinth aspect-[4/5] p-3 sm:p-6">
        <Image
          src={product.image}
          alt={`${product.name} pack`}
          width={400}
          height={400}
          sizes="(min-width: 1024px) 300px, 45vw"
          priority={priority}
          className={`h-full w-full object-contain ${soldOut ? "grayscale" : ""}`}
        />
      </div>

      <div className="mt-3 flex flex-col gap-0.5 px-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <h2 id={labelId} className="heading text-[15px] font-semibold leading-snug">
          {product.name}
        </h2>
        <p className="shrink-0 font-semibold tabular-nums text-ember-300">{formatKes(product.price)}</p>
      </div>

      <div className="mt-2 px-1">
        <p className={`text-sm font-medium ${soldOut ? "text-ash-300" : low ? "stock-low" : "text-ash-300"}`}>
          {soldOut ? "Sold out" : low ? `Only ${stock} left` : `${stock} left`}
        </p>
        <div
          className={`stock-bar mt-1.5 ${low ? "low" : ""}`}
          role="meter"
          aria-label={`${product.name} stock`}
          aria-valuemin={0}
          aria-valuemax={start}
          aria-valuenow={stock}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-1 px-0.5 pb-0.5 pt-3">
        <button
          type="button"
          className="btn-ghost h-11 w-11 shrink-0 !px-0 text-xl sm:h-12 sm:w-12"
          aria-label={`Remove one ${product.name}`}
          disabled={soldOut || qty <= 0}
          onClick={() => onChange(Math.max(0, qty - 1))}
        >
          −
        </button>
        <output
          className="min-w-8 text-center text-lg font-semibold tabular-nums text-ash-100"
          aria-live="polite"
          aria-label={`${qty} ${product.name} in cart`}
        >
          {qty}
        </output>
        <button
          type="button"
          className="btn-ghost h-11 w-11 shrink-0 !px-0 text-xl sm:h-12 sm:w-12"
          aria-label={`Add one ${product.name}`}
          disabled={soldOut || qty >= max}
          onClick={() => onChange(Math.min(max, qty + 1))}
        >
          +
        </button>
      </div>
      {!soldOut && qty >= max && qty > 0 && (
        <p className="px-1 pt-1 text-xs text-ash-300">{max === MAX_PER_ITEM ? `Max ${MAX_PER_ITEM} per order` : "That's all we have"}</p>
      )}
    </article>
  );
}
