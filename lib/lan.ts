/**
 * Public address of the site, from the SITE_URL environment variable
 * (e.g. https://ember.<your-subdomain>.workers.dev). Used for links in seller alerts.
 * Falls back to the local dev server when SITE_URL is not set.
 */
export function siteUrl(): string {
  const url = (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  return url || `http://localhost:${process.env.PORT ?? 3000}`;
}
