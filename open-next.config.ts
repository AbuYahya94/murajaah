import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache: every content page is rendered per request from the
// age-limited content cache (Workers KV, binding CONTENT_CACHE), so there is
// no stored HTML to manage. See lib/cached.ts and docs/DEPLOY.md.
export default defineCloudflareConfig({});
