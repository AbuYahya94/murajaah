import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { KVLike } from "./kv-cache";

/** Cloudflare bindings this app uses (wrangler.jsonc). */
export interface CfEnv {
  CONTENT_CACHE?: KVLike;
}

/**
 * The request's Cloudflare context when running on Workers (OpenNext), or
 * null in a plain Node process (`next start`, tests), where the in-memory
 * cache is used instead.
 */
export function cfContext(): { env: CfEnv; ctx: { waitUntil(p: Promise<unknown>): void } } | null {
  try {
    const c = getCloudflareContext();
    return c?.env ? { env: c.env as unknown as CfEnv, ctx: c.ctx } : null;
  } catch {
    return null;
  }
}
