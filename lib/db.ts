import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { SEED_PRODUCTS, type Product } from "./catalog";

const DB_PATH = path.join(process.cwd(), "data", "ember.db");

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL CHECK (stock >= 0),
  image TEXT NOT NULL,
  sort INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL,
  location TEXT NOT NULL,
  customer_name TEXT NULL,
  customer_phone TEXT NULL,
  note TEXT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  hidden INTEGER NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  token TEXT NULL,
  rating INTEGER NULL,
  rating_comment TEXT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  unit_price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
`;

// One connection per server process (kept across hot reloads in dev).
const g = globalThis as unknown as { __emberDb?: Database.Database };

export function db(): Database.Database {
  if (g.__emberDb) return g.__emberDb;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const conn = new Database(DB_PATH);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  conn.exec(SCHEMA);
  // Older databases lack the newer order columns: add any that are missing.
  const have = new Set((conn.prepare("PRAGMA table_info(orders)").all() as { name: string }[]).map((c) => c.name));
  const added: [string, string][] = [
    ["hidden", "INTEGER NOT NULL DEFAULT 0"],
    ["paid", "INTEGER NOT NULL DEFAULT 0"],
    ["token", "TEXT NULL"],
    ["rating", "INTEGER NULL"],
    ["rating_comment", "TEXT NULL"],
  ];
  for (const [col, type] of added) if (!have.has(col)) conn.exec(`ALTER TABLE orders ADD COLUMN ${col} ${type}`);
  const count = (conn.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n;
  if (count === 0) {
    const ins = conn.prepare("INSERT INTO products (id, name, price, stock, image, sort) VALUES (?, ?, ?, ?, ?, ?)");
    conn.transaction(() => SEED_PRODUCTS.forEach((p, i) => ins.run(p.id, p.name, p.price, p.startStock, p.image, i)))();
  }
  g.__emberDb = conn;
  return conn;
}

export function listProducts(): Product[] {
  return db().prepare("SELECT id, name, price, stock, image, sort FROM products ORDER BY sort").all() as Product[];
}
