import { ConvexClient } from "convex/browser";
import type {
  FunctionArgs,
  FunctionReference,
  FunctionReturnType,
} from "convex/server";
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import { authClient } from "./auth-client";

const ConvexContext = createContext<ConvexClient | undefined>();

/**
 * A value, or a getter for it. Passing a getter lets a query re-subscribe when
 * its arguments change (filter, page, selected id) instead of freezing the
 * values captured on first render.
 */
type MaybeAccessor<T> = T | (() => T);

function resolve<T>(value: MaybeAccessor<T>): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

export function ConvexProvider(props: {
  client: ConvexClient;
  children: JSX.Element;
}) {
  return <ConvexContext value={props.client}>{props.children}</ConvexContext>;
}

const CONVEX_URL = import.meta.env.VITE_CONVEX_URL as string;

if (!CONVEX_URL) {
  throw new Error("VITE_CONVEX_URL is required");
}

export const convexClient = new ConvexClient(CONVEX_URL, {
  expectAuth: true,
});

/**
 * Install the token fetcher, replacing any previous one. It reads the Better
 * Auth session at call time and answers `null` when there is none, which is
 * how Convex learns the browser is signed out.
 */
export function refreshAuth() {
  const fetchToken = async () => {
    try {
      const response = await authClient.convex.token({
        fetchOptions: { throw: false },
      });
      return response.data?.token ?? null;
    } catch {
      // Convex awaits this fetcher without a catch of its own, so a transport
      // failure has to resolve rather than reject: a rejection escapes as an
      // unhandled rejection and leaves the auth state machine waiting. `null`
      // means "no token"; the next `refreshAuth()` installs auth again.
      return null;
    }
  };

  convexClient.setAuth(fetchToken);
}

refreshAuth();

function useConvexClient() {
  const client = useContext(ConvexContext);
  if (!client) {
    throw new Error("ConvexClient must be used within ConvexProvider");
  }
  return client;
}

export function useQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: MaybeAccessor<FunctionArgs<Query>>,
) {
  const client = useConvexClient();
  // `ownedWrite`: these signals are written by Convex's subscription callbacks,
  // not by component code. The flag is defensive — those callbacks currently
  // run with no ambient owner, so Solid flags the writes either way — but it
  // keeps a deliberate callback write from ever being read as a stray write
  // from an owned scope.
  const [data, setData] = createSignal<FunctionReturnType<Query> | undefined>(
    undefined,
    { ownedWrite: true },
  );
  const [error, setError] = createSignal<Error | undefined>(undefined, {
    ownedWrite: true,
  });

  // Compute phase tracks `args`; the apply phase owns the subscription and
  // returns its cleanup. Changing the arguments disposes the old subscription
  // and starts a new one. With a plain object the compute phase has no reactive
  // reads, so this runs exactly once.
  createEffect(
    () => resolve(args),
    (currentArgs) => {
      setData(undefined);
      setError(undefined);

      const unsubscribe = client.onUpdate(
        query,
        currentArgs,
        (next) => {
          setData(() => next);
          setError(undefined);
        },
        (nextError) => {
          setData(undefined);
          setError(nextError);
        },
      );

      return () => unsubscribe();
    },
  );

  return {
    data,
    error,
    isLoading: createMemo(() => data() === undefined && error() === undefined),
  };
}
