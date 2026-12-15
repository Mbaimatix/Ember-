import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Product } from "./catalog";

// Schema and starting catalogue live in migrations/0001_init.sql and migrations/0002_seed.sql.
// Apply them with `npm run db:migrate` (local) or `npm run db:migrate:remote` (Cloudflare).

/** The Cloudflare D1 database bound as "DB" in wrangler.jsonc. */
export function db(): D1Database {
  return getCloudflareContext().env.DB;
}

/**
 * A statement that makes a db.batch() fail (and so roll back every statement in it) when the
 * statement just before it changed no rows. SQLite has no RAISE() outside triggers, so this
 * evaluates json() on invalid JSON, which throws; CASE only evaluates it when changes() = 0.
 */
export function failIfNoRowChanged(conn: D1Database, reason: string): D1PreparedStatement {
  return conn.prepare("SELECT CASE WHEN changes() = 0 THEN json(?1) END AS guard").bind(`!${reason}`);
}

export async function listProducts(): Promise<Product[]> {
  const { results } = await db().prepare("SELECT id, name, price, stock, image, sort FROM products ORDER BY sort").all<Product>();
  return results;
}
