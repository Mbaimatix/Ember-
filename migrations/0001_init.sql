-- Ember schema for Cloudflare D1. Matches the tables the better-sqlite3 version created
-- (including the columns it added later with ALTER TABLE), plus rate_hits for rate limiting.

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
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(customer_phone);

-- Sliding-window rate limiting: one row per request, keyed like "order:<ip>".
CREATE TABLE IF NOT EXISTS rate_hits (
  key TEXT NOT NULL,
  at INTEGER NOT NULL -- unix milliseconds
);
CREATE INDEX IF NOT EXISTS idx_rate_hits_key_at ON rate_hits(key, at);
CREATE INDEX IF NOT EXISTS idx_rate_hits_at ON rate_hits(at);
