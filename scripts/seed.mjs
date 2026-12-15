// Resets the demo: deletes all orders and puts every product back to its starting stock.
// Usage: npm run seed   (safe to run while the dev server is stopped or running)
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(here, "..", "data", "ember.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const products = [
  ["oris-double-apple", "Oris Double Apple", 20, 40],
  ["oris-strawberry", "Oris Strawberry", 25, 40],
  ["rothmans-mint", "Rothmans Mint", 30, 30],
  ["dunhill-single-switch", "Dunhill Single Switch", 35, 25],
  ["dunhill-double-switch", "Dunhill Double Switch", 40, 25],
];

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL,
  stock INTEGER NOT NULL CHECK (stock >= 0), image TEXT NOT NULL, sort INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL,
  location TEXT NOT NULL, customer_name TEXT NULL, customer_phone TEXT NULL, note TEXT NULL,
  total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new', hidden INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS order_items (order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, unit_price INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
`);
const upsert = db.prepare(`INSERT INTO products (id, name, price, stock, image, sort) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, price = excluded.price, stock = excluded.stock,
  image = excluded.image, sort = excluded.sort`);
db.transaction(() => {
  db.exec("DELETE FROM order_items; DELETE FROM orders; DELETE FROM sqlite_sequence WHERE name = 'orders';");
  products.forEach(([id, name, price, stock], i) => upsert.run(id, name, price, stock, `/products/${id}.webp`, i));
})();
db.close();
console.log(`Demo reset: ${products.length} products restocked, all orders cleared (${dbPath}).`);
