import "server-only";
import { db } from "./db";

/** Shop settings the seller changes from the admin page. */
export type ShopSettings = { open: boolean; etaMinutes: number };

const DEFAULTS: ShopSettings = { open: true, etaMinutes: 15 };

export function getSettings(): ShopSettings {
  const rows = db().prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    open: m.has("open") ? m.get("open") === "1" : DEFAULTS.open,
    etaMinutes: m.has("etaMinutes") ? Number(m.get("etaMinutes")) || DEFAULTS.etaMinutes : DEFAULTS.etaMinutes,
  };
}

export function saveSettings(patch: Partial<ShopSettings>): ShopSettings {
  const up = db().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  if (patch.open !== undefined) up.run("open", patch.open ? "1" : "0");
  if (patch.etaMinutes !== undefined) up.run("etaMinutes", String(patch.etaMinutes));
  return getSettings();
}
