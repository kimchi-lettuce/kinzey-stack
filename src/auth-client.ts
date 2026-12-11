import { createAuthClient } from "better-auth/client";
import type { BetterAuthClientPlugin } from "better-auth";
import {
  convexClient,
  crossDomainClient,
} from "@convex-dev/better-auth/client/plugins";

const baseURL = import.meta.env.VITE_CONVEX_SITE_URL as string;

if (!baseURL) {
  throw new Error("VITE_CONVEX_SITE_URL is required");
}

export const authClient = createAuthClient({
  baseURL,
  plugins: [convexClient(), crossDomainClient()],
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
    plugins: [convexClient(), crossDomainClient(), ...extraPlugins],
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
