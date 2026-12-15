// What the buyer's phone remembers between visits. Browser-only; every access is wrapped
// in try/catch because private browsing or full storage can make localStorage throw.
import { LOCATIONS, type Location } from "./catalog";

const BUYER_KEY = "ember-buyer-v1";
const LAST_ORDER_KEY = "ember-last-order-v1";
const LAST_ORDER_TTL = 24 * 3600_000;

export type SavedBuyer = { name: string; phone: string; location: Location | null; place?: string };
export type LastOrder = { code: string; token: string; at: number; items: { id: string; qty: number }[] };

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable: the shop still works, it just won't remember
  }
}

export function loadBuyer(): SavedBuyer | null {
  const b = read<SavedBuyer>(BUYER_KEY);
  if (!b || typeof b !== "object") return null;
  return {
    name: typeof b.name === "string" ? b.name : "",
    phone: typeof b.phone === "string" ? b.phone : "",
    location: LOCATIONS.includes(b.location as Location) ? (b.location as Location) : null,
    place: typeof b.place === "string" ? b.place.slice(0, 80) : "",
  };
}
export const saveBuyer = (b: SavedBuyer | null) => write(BUYER_KEY, b);

export function loadLastOrder(): LastOrder | null {
  const o = read<LastOrder>(LAST_ORDER_KEY);
  if (!o || typeof o.code !== "string" || typeof o.token !== "string" || !Array.isArray(o.items)) return null;
  if (Date.now() - o.at > LAST_ORDER_TTL) return null;
  return o;
}
export const saveLastOrder = (o: LastOrder | null) => write(LAST_ORDER_KEY, o);
