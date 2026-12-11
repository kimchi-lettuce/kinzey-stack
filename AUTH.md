# The auth surface

The same shape as `TOKENS.md`: what this package provides, what an app must supply,
and the decisions that are still open. Read it before changing anything that signs
people in.

## What the stack provides

`src/auth-client.ts`

- `authClient` — the default client with `convexClient()` and `crossDomainClient()`.
  Apps that do not want extra plugins import this and never think about it.
- `createAppAuthClient(extraPlugins)` — the same client with app plugins appended.
  Because Better Auth fixes its plugin set at construction, this is the only way an
  app can have `passkeyClient()` without copying the `baseURL` and both Convex
  plugins into its own file.
- `clearBetterAuthStorage()` — clears every `better-auth_*` key rather than the two
  keys we happen to know about, so a package upgrade that adds a key cannot leave a
  session behind on sign-out.

`CONVEX-BACKEND.md` carries the server-side layout rules. The auth *wiring* is
still written per app in `convex/auth.ts`, because it reads app config.

## What an app supplies

1. **`SITE_URL`** on the Convex deployment. Better Auth compares the request origin
   against it and fails with a bare "Failed to fetch" when they disagree.
2. **A dev origin list.** `localAppOrigins` in `convex/auth.ts` is app-local and does
   **not** follow `SITE_URL`. Moving ports means editing that array, `.env.local`, and
   `npx convex env set SITE_URL` — three places, and the failure names none of them.
3. **A relying party**, if it offers passkeys. `rpID` must be the bare hostname of
   `SITE_URL`, and WebAuthn refuses any origin that is not a secure context except
   `localhost`. Derive it; never hardcode `localhost`.
4. **A passkey UI**, if it offers passkeys. Nothing is enrolled without one.

## Passkeys

Additive, deliberately. Email + password keeps working, because a lost device must
not lock someone out of their own data and most users will never enrol one.

- Enrolment requires an existing session (`registration.requireSession: true`), so a
  passkey is never a way *in* for an account nobody has signed into.
- Two screens are needed and neither app has them yet: enrol (in account settings)
  and sign in with a passkey (on the sign-in form).
- **Verification status:** `pnpm verify` cannot drive WebAuthn without a virtual
  authenticator, so passkeys are checked by hand. Do not describe them as verified
  until either a CDP `WebAuthn.addVirtualAuthenticator` harness exists or a person
  has signed in with one and said so.

## Version constraint

`better-auth` and `@convex-dev/better-auth` move together, and `@better-auth/passkey`
follows `better-auth`. See `DECISIONS.md` — "Auth moves to better-auth 1.7 +
passkeys". Convex itself is intentionally not part of that change.
