// Fixed catalogue data shared by the seed, the server and the client.

export type SeedProduct = {
  id: string;
  name: string;
  price: number; // KES per stick
  startStock: number;
  image: string;
};

export const SEED_PRODUCTS: SeedProduct[] = [
  { id: "oris-double-apple", name: "Oris Double Apple", price: 20, startStock: 40, image: "/products/oris-double-apple.webp" },
  { id: "oris-strawberry", name: "Oris Strawberry", price: 25, startStock: 40, image: "/products/oris-strawberry.webp" },
  { id: "rothmans-mint", name: "Rothmans Mint", price: 30, startStock: 30, image: "/products/rothmans-mint.webp" },
  { id: "dunhill-single-switch", name: "Dunhill Single Switch", price: 35, startStock: 25, image: "/products/dunhill-single-switch.webp" },
  { id: "dunhill-double-switch", name: "Dunhill Double Switch", price: 40, startStock: 25, image: "/products/dunhill-double-switch.webp" },
];

export const START_STOCK: Record<string, number> = Object.fromEntries(
  SEED_PRODUCTS.map((p) => [p.id, p.startStock]),
);

export const OTHER_PLACE = "Somewhere else";
export const LOCATIONS = ["La Pergola", "Zone", "Student Lounge", "Boma Inn", OTHER_PLACE] as const;
export type Location = (typeof LOCATIONS)[number];
export const PLACE_MAX = 80;
/** How an order's delivery point is stored and shown: "Somewhere else: <what the buyer typed>". */
export const placeLabel = (location: string, place: string | null | undefined) =>
  location === OTHER_PLACE ? `${OTHER_PLACE}: ${(place ?? "").trim()}` : location;

export const MAX_PER_ITEM = 10;
export const LOW_STOCK = 5;

export const ORDER_STATUSES = ["new", "on_the_way", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type Product = {
  id: string;
  name: string;
  price: number;
  stock: number;
  image: string;
  sort: number;
};

export function formatKes(n: number) {
  return `KES ${n.toLocaleString("en-KE")}`;
}
