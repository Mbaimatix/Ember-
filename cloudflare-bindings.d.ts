// Cloudflare binding types used by cloudflare-env.d.ts and lib/*.ts.
// Imported (not the global runtime types) so the Worker's versions of fetch/Response/Request
// don't replace the browser ones used by the client components.
import type * as CF from "@cloudflare/workers-types/index";

declare global {
  type D1Database = CF.D1Database;
  type D1PreparedStatement = CF.D1PreparedStatement;
  type D1Result<T = unknown> = CF.D1Result<T>;
  type ImagesBinding = CF.ImagesBinding;
  type Fetcher = CF.Fetcher;
}

export {};
