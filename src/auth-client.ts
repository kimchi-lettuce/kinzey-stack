import { createAuthClient } from "better-auth/client";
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
