import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Backdrop from "@/components/Backdrop";
import { isAdmin } from "@/lib/admin-auth";
import { getAnalytics, PERIODS, type PeriodDays } from "@/lib/analytics";
import { formatKes, LOW_STOCK } from "@/lib/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ember analytics · Demo preview" };

const dayFmt = new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short", timeZone: "UTC" });
const weekdayFmt = new Intl.DateTimeFormat("en-KE", { weekday: "short", timeZone: "UTC" });
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const oneDp = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ""));

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  if (!(await isAdmin())) redirect("/admin");
  const asked = Number((await searchParams).days);
  const days = (PERIODS.find((p) => p.days === asked)?.days ?? 7) as PeriodDays;
  const a = await getAnalytics(days);
  const period = PERIODS.find((p) => p.days === days)!.label;
  const top = a.products[0];
  const maxSticks = Math.max(1, ...a.products.map((p) => p.sticks));
  const maxDaily = Math.max(1, ...a.daily.map((d) => d.sticks));
  const maxHour = Math.max(1, ...a.hours.map((h) => h.orders));
  const maxPlace = Math.max(1, ...a.places.map((p) => p.orders));
  const busiest = a.hours.reduce((b, h) => (h.orders > b.orders ? h : b), a.hours[0]);
  const rated = a.ratedGood + a.ratedBad;
  const restockSoon = a.products.filter((p) => p.stock <= LOW_STOCK || (p.daysLeft !== null && p.daysLeft < 3));

  return (
    <>
      <Backdrop variant="cedar" />
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <p className="wordmark text-2xl leading-none sm:text-3xl">EMBER</p>
            <h1 className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-ash-300">Sales analytics</h1>
          </div>
          <nav aria-label="Admin" className="flex flex-wrap items-center gap-2">
            <Link href="/admin" className="btn-ghost text-sm">
              Orders
            </Link>
            <Link href="/admin/analytics" aria-current="page" className="btn-lava !min-h-11 text-sm">
              Analytics
            </Link>
            <a href="/api/admin/export" download className="btn-ghost text-sm">
              Download CSV
            </a>
          </nav>
        </header>

        <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Time period">
          {PERIODS.map((p) => (
            <Link
              key={p.days}
              href={`/admin/analytics?days=${p.days}`}
              aria-current={p.days === days ? "true" : undefined}
              className={`${p.days === days ? "btn-lava !min-h-11" : "btn-ghost"} text-sm`}
            >
              {p.label}
            </Link>
          ))}
          <p className="text-xs text-ash-300">Cancelled orders are left out. Times are Nairobi time.</p>
        </div>

        {/* Headline numbers */}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label={`Revenue · ${period}`} value={formatKes(a.revenue)} accent />
          <Tile label="Orders" value={String(a.orders)} sub={a.orders ? `${formatKes(a.avgOrder)} average` : undefined} />
          <Tile label="Sticks sold" value={String(a.sticks)} sub={top && top.sticks > 0 ? `Best seller: ${top.name}` : undefined} />
          <Tile
            label="Cancelled"
            value={String(a.cancelled)}
            sub={a.cancelled ? `${pct(a.cancelRate)} of orders` : "None"}
          />
        </dl>

        {restockSoon.length > 0 && (
          <p className="mt-4 rounded-xl border border-[#ff7a2e] bg-[#ff5a1f]/15 px-4 py-3 text-sm text-ash-100" role="note">
            <strong>Restock soon:</strong>{" "}
            {restockSoon
              .map((p) => (p.stock === 0 ? `${p.name} (sold out)` : `${p.name} (${p.stock} left${p.daysLeft !== null ? `, about ${oneDp(p.daysLeft)} days` : ""})`))
              .join(" · ")}
          </p>
        )}

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {/* Which cigarettes sell fastest */}
          <section aria-labelledby="fast-h" className="glass glass-solid p-5 lg:col-span-2">
            <h2 id="fast-h" className="heading text-lg font-semibold">
              Selling fastest
            </h2>
            <p className="mt-1 text-sm text-ash-300">Sticks sold in the last {days === 1 ? "day" : `${days} days`}, fastest first.</p>
            {a.sticks === 0 ? (
              <Empty />
            ) : (
              <ul className="mt-4 space-y-3">
                {a.products.map((p, i) => (
                  <li key={p.id} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 sm:grid-cols-[12rem_1fr]">
                    <span className="truncate text-sm text-ash-100">
                      <span className="text-ash-300">{i + 1}.</span> {p.name}
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        tabIndex={0}
                        className="chart-mark bar-h"
                        style={{ width: `${Math.max(p.sticks ? 2 : 0, (p.sticks / maxSticks) * 85)}%` }}
                        aria-label={`${p.name}: ${p.sticks} sticks, ${formatKes(p.revenue)}`}
                      >
                        <span className="chart-tip" role="tooltip">
                          {p.name}
                          <br />
                          {p.sticks} sticks · {formatKes(p.revenue)} · {p.orders} orders
                        </span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-ash-100">{p.sticks}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <caption className="sr-only">Sales and stock per product</caption>
                <thead>
                  <tr className="text-left text-xs text-ash-300">
                    <th scope="col" className="pb-2 font-medium">Product</th>
                    <th scope="col" className="pb-2 text-right font-medium">Sticks</th>
                    <th scope="col" className="pb-2 text-right font-medium">Per day</th>
                    <th scope="col" className="pb-2 text-right font-medium">Revenue</th>
                    <th scope="col" className="pb-2 text-right font-medium">In stock</th>
                    <th scope="col" className="pb-2 text-right font-medium">Runs out in</th>
                  </tr>
                </thead>
                <tbody>
                  {a.products.map((p) => (
                    <tr key={p.id} className="border-t border-[#2a2624]">
                      <td className="py-2 text-ash-100">{p.name}</td>
                      <td className="py-2 text-right tabular-nums text-ash-100">{p.sticks}</td>
                      <td className="py-2 text-right tabular-nums text-ash-100">{oneDp(p.perDay)}</td>
                      <td className="py-2 text-right tabular-nums text-ash-100">{formatKes(p.revenue)}</td>
                      <td className={`py-2 text-right tabular-nums ${p.stock <= LOW_STOCK ? "font-semibold text-lava-400" : "text-ash-100"}`}>
                        {p.stock}
                      </td>
                      <td className="py-2 text-right tabular-nums text-ash-100">
                        {p.stock === 0 ? "Sold out" : p.daysLeft === null ? "—" : `${oneDp(p.daysLeft)} days`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-ash-300">“Runs out in” assumes the same pace as this period.</p>
            </div>
          </section>

          {/* Day by day (or hour by hour for Today) */}
          {days > 1 && (
            <section aria-labelledby="daily-h" className="glass glass-solid p-5 lg:col-span-2">
              <h2 id="daily-h" className="heading text-lg font-semibold">
                Sticks sold per day
              </h2>
              <Columns
                items={a.daily.map((d) => ({
                  key: d.date,
                  value: d.sticks,
                  label: days <= 7 ? weekdayFmt.format(new Date(`${d.date}T00:00:00Z`)) : dayFmt.format(new Date(`${d.date}T00:00:00Z`)),
                  tip: `${dayFmt.format(new Date(`${d.date}T00:00:00Z`))}: ${d.sticks} sticks · ${formatKes(d.revenue)}`,
                }))}
                max={maxDaily}
                labelEvery={days <= 7 ? 1 : 5}
              />
            </section>
          )}

          <section aria-labelledby="hours-h" className="glass glass-solid p-5">
            <h2 id="hours-h" className="heading text-lg font-semibold">
              Busiest hours
            </h2>
            <p className="mt-1 text-sm text-ash-300">
              {a.orders ? `Most orders come in around ${hourLabel(busiest.hour)}.` : "Orders per hour of the day."}
            </p>
            {a.orders === 0 ? (
              <Empty />
            ) : (
              <Columns
                items={a.hours.map((h) => ({
                  key: String(h.hour),
                  value: h.orders,
                  label: hourLabel(h.hour).slice(0, 2),
                  tip: `${hourLabel(h.hour)}–${hourLabel((h.hour + 1) % 24)}: ${h.orders} orders`,
                }))}
                max={maxHour}
                labelEvery={3}
              />
            )}
          </section>

          <section aria-labelledby="places-h" className="glass glass-solid p-5">
            <h2 id="places-h" className="heading text-lg font-semibold">
              Orders by delivery point
            </h2>
            {a.places.length === 0 ? (
              <Empty />
            ) : (
              <ul className="mt-4 space-y-3">
                {a.places.map((p) => (
                  <li key={p.location} className="grid grid-cols-[8rem_1fr] items-center gap-3">
                    <span className="truncate text-sm text-ash-100">{p.location}</span>
                    <span className="flex items-center gap-2">
                      <span
                        tabIndex={0}
                        className="chart-mark bar-h"
                        style={{ width: `${(p.orders / maxPlace) * 80}%` }}
                        aria-label={`${p.location}: ${p.orders} orders, ${formatKes(p.revenue)}`}
                      >
                        <span className="chart-tip" role="tooltip">
                          {p.location}: {p.orders} orders · {formatKes(p.revenue)}
                        </span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-ash-100">{p.orders}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="heading mt-6 text-base font-semibold">Buyer ratings</h3>
            <p className="mt-1 text-sm text-ash-100">
              {rated === 0
                ? "No ratings yet. Buyers can rate once an order is delivered."
                : `${a.ratedGood} good, ${a.ratedBad} bad (${pct(a.ratedGood / rated)} happy).`}
            </p>
          </section>
        </div>
      </div>
    </>
  );
}

function Tile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="glass glass-solid p-4">
      <dt className="text-xs text-ash-300">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums ${accent ? "text-ember-300" : "text-ash-100"}`}>{value}</dd>
      {sub && <dd className="mt-0.5 truncate text-xs text-ash-300">{sub}</dd>}
    </div>
  );
}

function Empty() {
  return <p className="mt-4 text-sm text-ash-300">No sales in this period yet.</p>;
}

/** Simple column chart: one series, so no legend; hover or focus a column for its numbers. */
function Columns({
  items,
  max,
  labelEvery,
}: {
  items: { key: string; value: number; label: string; tip: string }[];
  max: number;
  labelEvery: number;
}) {
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  return (
    <div className="mt-4 grid grid-cols-[2rem_1fr] gap-2">
      <div className="relative h-40 text-right text-[11px] tabular-nums text-ash-300" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>
            {t}
          </span>
        ))}
      </div>
      <div>
        <div className="relative h-40">
          {ticks.map((t) => (
            <span key={t} aria-hidden="true" className="absolute inset-x-0 h-px bg-[#2a2624]" style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          <ol className="absolute inset-0 flex items-end gap-[2px]">
            {items.map((it) => (
              <li key={it.key} className="flex h-full flex-1 items-end justify-center">
                <span
                  tabIndex={0}
                  className="chart-mark bar-v"
                  style={{ height: `${(it.value / top) * 100}%` }}
                  aria-label={it.tip}
                >
                  <span className="chart-tip" role="tooltip">
                    {it.tip}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <ol className="mt-1 flex gap-[2px] text-center text-[11px] text-ash-300" aria-hidden="true">
          {items.map((it, i) => (
            <li key={it.key} className="flex-1 truncate">
              {i % labelEvery === 0 ? it.label : ""}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
