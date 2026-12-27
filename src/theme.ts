import { createEffect, createSignal, untrack } from "solid-js";

/**
 * Appearance: light, dark, or follow the system — the shared mechanism.
 *
 * Values stay per app (see TOKENS.md); this only owns the plumbing every app
 * would otherwise re-implement and get subtly wrong:
 *
 *   - resolve "system" against `prefers-color-scheme` and listen for changes
 *   - write `data-theme` on <html> and swap `color-scheme` with it, so form
 *     controls, scrollbars and the UI SDK's `light-dark()` tokens follow the
 *     chosen appearance rather than the operating system
 *   - keep `<meta name="theme-color">` (and iOS's standalone status bar) in step
 *   - remember the choice locally for a correct first paint and the sign-in
 *     screen, and `follow()` a server-stored value once a query lands, so the
 *     choice follows the person across devices
 *
 * Create one per app (module scope, imported before the first render):
 *
 *     export const theme = createTheme({
 *       storageKey: "life-portal.theme",
 *       colors: { light: "#f6f8fb", dark: "#0b111a" },
 *     });
 *
 * Then in the app shell: `theme.follow(() => prefs.data()?.theme)`.
 */

export const THEME_MODES = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = "light" | "dark";

export const DEFAULT_THEME_MODE: ThemeMode = "system";
export const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

/** iOS standalone status bar: dark text on a light page, light text on a dark one. */
const STATUS_BAR: Record<ResolvedTheme, string> = {
  light: "default",
  dark: "black",
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

/** Anything unknown (bad storage, an older row) falls back to following the OS. */
export function normalizeThemeMode(value: unknown): ThemeMode {
  return isThemeMode(value) ? value : DEFAULT_THEME_MODE;
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === "system") return prefersDark ? "dark" : "light";
  return mode;
}

export interface ThemeOptions {
  /**
   * localStorage key for the local copy. One per app: two apps on one origin
   * must not overwrite each other's choice.
   */
  storageKey: string;
  /** Browser-chrome colours for `<meta name="theme-color">`, per appearance. */
  colors?: Partial<Record<ResolvedTheme, string>>;
  /**
   * Also keep `<meta name="apple-mobile-web-app-status-bar-style">` in step for
   * iOS standalone (home-screen) use. Default true.
   */
  statusBar?: boolean;
}

export interface Theme {
  /** The chosen mode; may be "system". */
  mode: () => ThemeMode;
  /** What is on screen right now: "light" or "dark". */
  resolved: () => ResolvedTheme;
  /** Pick an appearance: applied at once and remembered locally. */
  setMode: (mode: ThemeMode) => void;
  /**
   * Follow a value stored on the server (e.g. a Convex preferences query). Call
   * from a component body: once the stored value lands it wins over the local
   * guess, and when it agrees with the current choice nothing happens — so
   * picking a theme does not fight the query.
   */
  follow: (stored: () => ThemeMode | null | undefined) => void;
  /** Stop listening to the OS and remove `data-theme` from <html>. */
  dispose: () => void;
}

export function createTheme(options: ThemeOptions): Theme {
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(SYSTEM_DARK_QUERY)
      : undefined;
  const prefersDark = () => media?.matches ?? true;

  const readStored = (): ThemeMode => {
    try {
      return normalizeThemeMode(window.localStorage.getItem(options.storageKey));
    } catch {
      // Private browsing or a locked-down webview: fall through to the OS.
      return DEFAULT_THEME_MODE;
    }
  };
  const writeStored = (mode: ThemeMode) => {
    try {
      window.localStorage.setItem(options.storageKey, mode);
    } catch {
      // Storage unavailable — the database copy still carries the choice.
    }
  };

  const [mode, setModeSignal] = createSignal<ThemeMode>(readStored());
  const [resolved, setResolved] = createSignal<ResolvedTheme>(
    resolveTheme(mode(), prefersDark()),
  );

  const paint = () => {
    const value = resolveTheme(mode(), prefersDark());
    setResolved(value);
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.dataset.theme = value;
    root.style.colorScheme = value;
    const color = options.colors?.[value];
    if (color) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
    }
    if (options.statusBar !== false) {
      document
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.setAttribute("content", STATUS_BAR[value]);
    }
  };

  // First paint runs at creation, so importing the app's theme module before
  // render is enough for the first frame to be right.
  paint();

  const onSystemChange = () => {
    // Only matters while following the OS; an explicit choice wins.
    if (mode() === "system") paint();
  };
  media?.addEventListener("change", onSystemChange);

  const setMode = (next: ThemeMode) => {
    const value = normalizeThemeMode(next);
    writeStored(value);
    setModeSignal(value);
    paint();
  };

  const follow = (stored: () => ThemeMode | null | undefined) => {
    createEffect(stored, (value) => {
      // The apply phase is not a tracking scope; reading the current mode is a
      // comparison, not a dependency.
      untrack(() => {
        if (value && value !== mode()) setMode(value);
      });
    });
  };

  const dispose = () => {
    media?.removeEventListener("change", onSystemChange);
    if (typeof document === "undefined") return;
    delete document.documentElement.dataset.theme;
    document.documentElement.style.removeProperty("color-scheme");
  };

  return { mode, resolved, setMode, follow, dispose };
}
