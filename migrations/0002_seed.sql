-- Starting catalogue, generated from SEED_PRODUCTS in lib/catalog.ts
-- (id, name, price, startStock -> stock, image, array index -> sort).
INSERT INTO products (id, name, price, stock, image, sort) VALUES
  ('oris-double-apple', 'Oris Double Apple', 20, 40, '/products/oris-double-apple.webp', 0),
  ('oris-strawberry', 'Oris Strawberry', 25, 40, '/products/oris-strawberry.webp', 1),
  ('rothmans-mint', 'Rothmans Mint', 30, 30, '/products/rothmans-mint.webp', 2),
  ('dunhill-single-switch', 'Dunhill Single Switch', 35, 25, '/products/dunhill-single-switch.webp', 3),
  ('dunhill-double-switch', 'Dunhill Double Switch', 40, 25, '/products/dunhill-double-switch.webp', 4)
ON CONFLICT(id) DO NOTHING;
