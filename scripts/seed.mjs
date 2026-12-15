// Resets the demo: deletes all orders and puts every product back to its starting stock.
// Usage: npm run seed              (local D1 used by `npm run dev` / `npm run preview`)
//        npm run seed -- --remote  (the live Cloudflare D1 database: wipes real orders)
// Products come from migrations/0002_seed.sql, which is generated from SEED_PRODUCTS in lib/catalog.ts.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const remote = process.argv.includes("--remote");

const seed = fs
  .readFileSync(path.join(appDir, "migrations", "0002_seed.sql"), "utf8")
  .replace("ON CONFLICT(id) DO NOTHING", "ON CONFLICT(id) DO UPDATE SET name = excluded.name, price = excluded.price, stock = excluded.stock, image = excluded.image, sort = excluded.sort");
const sql = `DELETE FROM order_items;
DELETE FROM orders;
DELETE FROM sqlite_sequence WHERE name = 'orders';
DELETE FROM rate_hits;
${seed}`;

const file = path.join(os.tmpdir(), `ember-reset-${Date.now()}.sql`);
fs.writeFileSync(file, sql);
try {
  execFileSync("npx", ["wrangler", "d1", "execute", "ember-db", remote ? "--remote" : "--local", `--file=${file}`, "--yes"], {
    cwd: appDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  console.log(`Demo reset (${remote ? "remote" : "local"} D1): products restocked, all orders cleared.`);
} finally {
  fs.rmSync(file, { force: true });
}
