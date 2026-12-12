import { createAuthClient } from "better-auth/client";
import type { BetterAuthClientPlugin } from "better-auth";
import {
  convexClient,
  crossDomainClient,
} from "@convex-dev/better-auth/client/plugins";

/**
 * Where the auth endpoints live, from the browser's point of view.
 *
 * In production this is `/api/auth` on the app's own origin, reverse proxied to the
 * Convex site, because the app and the deployment are different registrable domains:
 * *.vercel.app and *.convex.cloud are both on the Public Suffix List, so a cookie set
 * by one is third-party to the other and gets dropped. Sign-in then "succeeds" and
 * every query arrives unauthenticated.
 *
 * Better Auth requires an absolute URL, so a path is resolved against the current
 * origin here rather than rejected at runtime.
 */
function authBaseUrl(): string {
  const raw = (import.meta.env.VITE_AUTH_BASE_URL as string | undefined) ?? (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined);
  if (!raw) throw new Error("VITE_AUTH_BASE_URL or VITE_CONVEX_SITE_URL is required");
  if (typeof window === "undefined") return raw;
  return new URL(raw, window.location.origin).toString().replace(/\/$/, "");
}

const baseURL = authBaseUrl();

/**
 * True when auth is proxied through this page's own origin. Cookies are then
 * first-party, and the cross-domain plugin — which mirrors the session into
 * localStorage and trades one-time tokens — is not needed. Keeping it costs a
 * storage write that a privacy-restricted browser can refuse, which surfaces as
 * "Access to storage is not allowed from this context".
 */
const sameOriginAuth =
  typeof window !== "undefined" && new URL(baseURL).origin === window.location.origin;

const basePlugins = () =>
  sameOriginAuth ? [convexClient()] : [convexClient(), crossDomainClient()];

export const authClient = createAuthClient({
  baseURL,
  plugins: basePlugins(),
});

/**
 * Build a client with app-specific plugins added.
 *
 * Better Auth fixes its plugin set at construction, so an app cannot bolt
 * `passkeyClient()` onto the shared instance. Without this factory each app
 * would copy the `baseURL` plus the two Convex plugins above, and that copy is
 * exactly the drift the stack exists to prevent. `authClient` stays the plain
 * default, so existing apps are unaffected.
 */
export function createAppAuthClient(extraPlugins: BetterAuthClientPlugin[] = []) {
  return createAuthClient({
    baseURL,
    plugins: [...basePlugins(), ...extraPlugins],
  });
}

const betterAuthStoragePrefix = "better-auth_";

export function clearBetterAuthStorage() {
  if (typeof window === "undefined") return;

  // The cross-domain client mirrors the session cookie and the session payload
  // into localStorage under `better-auth_*` keys. Scan by prefix instead of
  // naming the two keys we happen to know about: a package upgrade that adds
  // or renames a key would otherwise leave a stale session behind on sign-out.
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith(betterAuthStoragePrefix)) {
      window.localStorage.removeItem(key);
    }
  }
}
