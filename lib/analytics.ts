import "server-only";
import { db } from "./db";

export const PERIODS = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
] as const;
export type PeriodDays = (typeof PERIODS)[number]["days"];

export type ProductStat = {
  id: string;
  name: string;
  sticks: number;
  revenue: number;
  orders: number;
  stock: number;
  perDay: number;
  /** Days until it sells out at the current pace; null when nothing sold. */
  daysLeft: number | null;
};

export type Analytics = {
  days: PeriodDays;
  orders: number;
  revenue: number;
  sticks: number;
  avgOrder: number;
  cancelled: number;
  cancelRate: number;
  ratedGood: number;
  ratedBad: number;
  products: ProductStat[];
  daily: { date: string; sticks: number; revenue: number }[];
  hours: { hour: number; orders: number }[];
  places: { location: string; orders: number; revenue: number }[];
};

// All dates are Nairobi time (UTC+3). Cancelled orders never count as sales.
const NAIROBI_DAY = "date(o.created_at, '+3 hours')";

export async function getAnalytics(days: PeriodDays): Promise<Analytics> {
  const conn = db();
  const since = (await conn.prepare("SELECT date('now', '+3 hours', ?1) AS d").bind(`-${days - 1} days`).first<{ d: string }>())!.d;
  const inRange = `${NAIROBI_DAY} >= ?1`;
  const sold = `${inRange} AND o.status != 'cancelled'`;
  const q = (sql: string) => conn.prepare(sql).bind(since);

  const [totalsRes, cancelledRes, rowsRes, dailyRes, dailyRevenueRes, hourRes, placesRes] = await conn.batch([
    q(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(o.total), 0) AS revenue,
              COALESCE(SUM(CASE WHEN o.rating = 1 THEN 1 END), 0) AS ratedGood,
              COALESCE(SUM(CASE WHEN o.rating = -1 THEN 1 END), 0) AS ratedBad
       FROM orders o WHERE ${sold}`,
    ),
    q(`SELECT COUNT(*) AS n FROM orders o WHERE ${inRange} AND o.status = 'cancelled'`),
    q(
      `SELECT p.id, p.name, p.stock,
              COALESCE(SUM(oi.qty), 0) AS sticks,
              COALESCE(SUM(oi.qty * oi.unit_price), 0) AS revenue,
              COUNT(DISTINCT oi.order_id) AS orders
       FROM products p
       LEFT JOIN (
         SELECT oi.* FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE ${sold}
       ) oi ON oi.product_id = p.id
       GROUP BY p.id ORDER BY sticks DESC, p.sort`,
    ),
    q(
      `SELECT ${NAIROBI_DAY} AS date, COALESCE(SUM(oi.qty), 0) AS sticks
       FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE ${sold} GROUP BY date`,
    ),
    q(`SELECT ${NAIROBI_DAY} AS date, SUM(o.total) AS revenue FROM orders o WHERE ${sold} GROUP BY date`),
    q(`SELECT CAST(strftime('%H', o.created_at, '+3 hours') AS INTEGER) AS hour, COUNT(*) AS orders FROM orders o WHERE ${sold} GROUP BY hour`),
    q(
      `SELECT CASE WHEN o.location LIKE 'Somewhere else:%' THEN 'Somewhere else' ELSE o.location END AS location,
              COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${sold}
       GROUP BY 1 ORDER BY orders DESC`,
    ),
  ]);

  const totals = totalsRes.results[0] as { orders: number; revenue: number; ratedGood: number; ratedBad: number };
  const cancelled = (cancelledRes.results[0] as { n: number }).n;

  const rows = rowsRes.results as Omit<ProductStat, "perDay" | "daysLeft">[];
  const products = rows.map((r) => {
    const perDay = r.sticks / days;
    return { ...r, perDay, daysLeft: perDay > 0 ? r.stock / perDay : null };
  });

  const dailyRows = dailyRes.results as { date: string; sticks: number }[];
  const dailyRevenue = dailyRevenueRes.results as { date: string; revenue: number }[];
  const byDate = new Map(dailyRows.map((r) => [r.date, r.sticks]));
  const revByDate = new Map(dailyRevenue.map((r) => [r.date, r.revenue]));
  const daily = Array.from({ length: days }, (_, i) => {
    const d = new Date(`${since}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    return { date, sticks: byDate.get(date) ?? 0, revenue: revByDate.get(date) ?? 0 };
  });

  const hourRows = hourRes.results as { hour: number; orders: number }[];
  const byHour = new Map(hourRows.map((r) => [r.hour, r.orders]));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: byHour.get(hour) ?? 0 }));

  const places = placesRes.results as Analytics["places"];

  const sticks = products.reduce((s, p) => s + p.sticks, 0);
  const all = totals.orders + cancelled;
  return {
    days,
    ...totals,
    sticks,
    avgOrder: totals.orders ? Math.round(totals.revenue / totals.orders) : 0,
    cancelled,
    cancelRate: all ? cancelled / all : 0,
    products,
    daily,
    hours,
    places,
  };
}
