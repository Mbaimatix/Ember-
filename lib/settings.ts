import "server-only";
import { db } from "./db";

/** Shop settings the seller changes from the admin page. */
export type ShopSettings = { open: boolean; etaMinutes: number };

const DEFAULTS: ShopSettings = { open: true, etaMinutes: 15 };

export async function getSettings(): Promise<ShopSettings> {
  const { results: rows } = await db().prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    open: m.has("open") ? m.get("open") === "1" : DEFAULTS.open,
    etaMinutes: m.has("etaMinutes") ? Number(m.get("etaMinutes")) || DEFAULTS.etaMinutes : DEFAULTS.etaMinutes,
  };
}

export async function saveSettings(patch: Partial<ShopSettings>): Promise<ShopSettings> {
  const conn = db();
  const up = conn.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const writes: D1PreparedStatement[] = [];
  if (patch.open !== undefined) writes.push(up.bind("open", patch.open ? "1" : "0"));
  if (patch.etaMinutes !== undefined) writes.push(up.bind("etaMinutes", String(patch.etaMinutes)));
  if (writes.length) await conn.batch(writes);
  return getSettings();
}
