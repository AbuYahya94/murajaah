/**
 * Which Quran API this app talks to.
 *
 * - "public": the legacy, credential-free Quran.com v4 endpoint. Works today
 *   with no setup, same routes, query params and response shapes.
 * - "prelive" / "production": Quran Foundation's credentialed Content API
 *   (OAuth2 client_credentials, scope=content). Selected automatically when
 *   QF_CLIENT_ID and QF_CLIENT_SECRET are set. Server-side only.
 */
export type QfMode = "public" | "prelive" | "production";

export interface QfConfig {
  mode: QfMode;
  /** Base for content routes, without trailing slash, e.g. .../content/api/v4 */
  contentBase: string;
  /** OAuth2 server base, only for credentialed modes. */
  authBase?: string;
  clientId?: string;
  clientSecret?: string;
}

const ENDPOINTS = {
  public: { contentBase: "https://api.quran.com/api/v4" },
  prelive: {
    contentBase: "https://apis-prelive.quran.foundation/content/api/v4",
    authBase: "https://prelive-oauth2.quran.foundation",
  },
  production: {
    contentBase: "https://apis.quran.foundation/content/api/v4",
    authBase: "https://oauth2.quran.foundation",
  },
} as const;

export function resolveConfig(env: Record<string, string | undefined> = process.env): QfConfig {
  const clientId = env.QF_CLIENT_ID?.trim();
  const clientSecret = env.QF_CLIENT_SECRET?.trim();
  // Optional overrides: a local counting proxy (scripts/measure.mjs) or the
  // local stand-in gateway used by the end-to-end test (test/e2e).
  const override = env.QF_CONTENT_BASE?.trim().replace(/\/+$/, "");
  if (!clientId || !clientSecret) return { mode: "public", contentBase: override || ENDPOINTS.public.contentBase };
  const mode: QfMode = env.QF_ENV?.trim() === "production" ? "production" : "prelive";
  const authOverride = env.QF_AUTH_BASE?.trim().replace(/\/+$/, "");
  return { mode, ...ENDPOINTS[mode], ...(override ? { contentBase: override } : {}), ...(authOverride ? { authBase: authOverride } : {}), clientId, clientSecret };
}

/** Base for relative audio paths returned by the recitation endpoints. */
export const AUDIO_BASE = "https://verses.quran.com/";

/** Absolute audio URL from what the API returns (relative path, // or absolute). */
export function audioUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith("//")) return `https:${path}`;
  return AUDIO_BASE + path.replace(/^\/+/, "");
}
