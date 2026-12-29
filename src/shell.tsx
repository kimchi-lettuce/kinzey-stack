import { Show, createSignal, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";

/**
 * Pull-to-refresh for touch screens, like a native app: drag down from the top
 * of the scroll area, release past the threshold, and the current screen
 * refreshes while a small spinner shows.
 *
 * Only engages when the scroll root is already at the top and the gesture is
 * mostly vertical, so normal scrolling and horizontal rails are untouched.
 * `touchmove` is non-passive because once a pull is claimed it must prevent the
 * browser's own bounce/reload.
 *
 * The indicator sits inside the scroll root (sticky at the top) rather than at
 * a fixed viewport offset, so it works under any header height and respects the
 * frame's safe areas. Styling comes from the app via `indicatorClass`.
 */
export type PullToRefreshProps = {
  onRefresh: () => void | Promise<void>;
  children: JSX.Element;
  /** App-owned colours/border/shadow for the spinner bubble. */
  indicatorClass?: string;
  /** Touches inside a matching element are ignored (e.g. an open chat sheet). */
  ignoreSelector?: string;
};

export function PullToRefresh(props: PullToRefreshProps) {
  const THRESHOLD = 64;
  const MAX = 110;
  const RESISTANCE = 0.45;
  /** How far the content stays pulled down while the spinner is showing. */
  const REFRESH_HOLD = 56;
  const SPINNER_SIZE = 36;

  const [pull, setPull] = createSignal(0);
  const [refreshing, setRefreshing] = createSignal(false);
  const [settling, setSettling] = createSignal(false);

  let startY = 0;
  let startX = 0;
  let tracking = false;
  let vertical: boolean | null = null;
  let surface: HTMLElement | undefined;

  // The frame scrolls its own <main data-scroll-root>, not the window.
  const scrolled = () => {
    const root = surface?.closest<HTMLElement>("[data-scroll-root]");
    return (root ? root.scrollTop : window.scrollY) > 0;
  };

  const ignored = (e: TouchEvent) => {
    if (!props.ignoreSelector) return false;
    const target = e.target as { closest?: (selector: string) => Element | null } | null;
    return !!target?.closest?.(props.ignoreSelector);
  };

  const reset = () => {
    tracking = false;
    vertical = null;
    setPull(0);
  };

  const onTouchStart = (e: TouchEvent) => {
    if (ignored(e)) return;
    if (e.touches.length !== 1 || scrolled() || refreshing()) return;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    tracking = true;
    vertical = null;
    setSettling(false);
  };

  const onTouchMove = (e: TouchEvent) => {
    if (ignored(e)) return;
    if (!tracking || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;

    if (vertical === null) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      vertical = Math.abs(dy) > Math.abs(dx) * 1.2;
      if (!vertical) {
        tracking = false;
        return;
      }
    }

    if (scrolled()) {
      reset();
      return;
    }
    if (dy <= 0) {
      setPull(0);
      return;
    }

    if (e.cancelable) e.preventDefault();
    setPull(Math.min(MAX, dy * RESISTANCE));
  };

  const finish = async () => {
    if (!tracking) return;
    const at = pull();
    reset();

    if (refreshing()) return;
    if (at < THRESHOLD) {
      if (at > 0) {
        setSettling(true);
        setPull(0);
        window.setTimeout(() => setSettling(false), 220);
      }
      return;
    }

    setRefreshing(true);
    setSettling(true);
    setPull(REFRESH_HOLD);

    const started = Date.now();
    try {
      await props.onRefresh();
    } catch {
      // A failed refresh still settles; the page shows its own error state.
    }
    const wait = Math.max(0, 550 - (Date.now() - started));
    if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));

    setRefreshing(false);
    setPull(0);
    window.setTimeout(() => setSettling(false), 220);
  };

  const onTouchCancel = () => {
    if (refreshing()) return;
    reset();
    setSettling(true);
    setPull(0);
    window.setTimeout(() => setSettling(false), 220);
  };

  onSettled(() => {
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", finish, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", finish);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  });

  const progress = () => Math.min(1, pull() / THRESHOLD);
  const visible = () => refreshing() || pull() > 0;
  const indicatorY = () =>
    refreshing() ? (REFRESH_HOLD - SPINNER_SIZE) / 2 : (pull() - SPINNER_SIZE) / 2;

  return (
    <div>
      <div
        style={{
          position: "sticky",
          top: "0px",
          height: "0px",
          "z-index": 10,
          display: "flex",
          "justify-content": "center",
          "pointer-events": "none",
        }}
      >
        <div
          role="status"
          aria-live="polite"
          class={props.indicatorClass}
          style={{
            width: `${SPINNER_SIZE}px`,
            height: `${SPINNER_SIZE}px`,
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
            "border-radius": "9999px",
            transform: `translateY(${indicatorY()}px)`,
            opacity: visible() ? 1 : 0,
            transition: settling() ? "transform 200ms ease-out, opacity 160ms ease-out" : undefined,
          }}
        >
          <Show
            when={refreshing()}
            fallback={
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                style={{ transform: `rotate(${progress() * 180}deg)` }}
              >
                <path d="M8 2.5v10M4 8.5l4 4 4-4" />
              </svg>
            }
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-opacity="0.2" stroke-width="2" />
              <path d="M8 2a6 6 0 0 1 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0 8 8"
                  to="360 8 8"
                  dur="0.9s"
                  repeatCount="indefinite"
                />
              </path>
            </svg>
            <span
              style={{
                position: "absolute",
                width: "1px",
                height: "1px",
                overflow: "hidden",
                clip: "rect(0 0 0 0)",
                "white-space": "nowrap",
              }}
            >
              Refreshing…
            </span>
          </Show>
        </div>
      </div>
      <div
        ref={(el) => {
          surface = el;
        }}
        style={{
          transform: pull() > 0 ? `translateY(${pull()}px)` : undefined,
          transition: settling() ? "transform 220ms ease-out" : undefined,
        }}
      >
        {props.children}
      </div>
    </div>
  );
}

export type AppFrameProps = {
  /** Content inside the safe-area header slot (the frame supplies the `<header>` and top inset). */
  header: JSX.Element;
  /** App styling for the header slot (background, border, z-index, height of the inner bar). */
  headerClass?: string;
  /** Main scrolling content; the frame owns the one scroll root. */
  children: JSX.Element;
  mainClass?: string;
  mainRef?: (element: HTMLElement) => void;
  /** Bottom tab bar content; omit it on screens that replace the tabs. */
  tabbar?: JSX.Element;
  /** App styling for the bottom bar (border, background, responsive hiding). The frame adds the bottom safe-area inset. */
  tabbarClass?: string;
  /** Enables pull-to-refresh on the scroll root. */
  onRefresh?: () => void | Promise<void>;
  refreshIndicatorClass?: string;
  refreshIgnoreSelector?: string;
  /** Root classes, e.g. page background/text colour. */
  class?: string;
};

/**
 * The signed-in app frame used by every app on the stack.
 *
 * One viewport-height flex column: a safe-area-aware header, one scrollable
 * `<main data-scroll-root>`, and an optional bottom bar that sits in normal
 * flow with the home-indicator inset — never `position: fixed`, which iOS
 * standalone PWAs misplace. Pull-to-refresh hangs off the same scroll root.
 * Colours, borders and responsive visibility stay with the app via the class
 * props; this component owns only structure and platform insets.
 */
export function AppFrame(props: AppFrameProps) {
  return (
    <div
      class={props.class}
      style={{
        display: "flex",
        height: "100dvh",
        "min-height": 0,
        width: "100%",
        "min-width": 0,
        "flex-direction": "column",
        overflow: "hidden",
      }}
    >
      <header
        class={props.headerClass}
        style={{
          "flex-shrink": 0,
          "padding-top": "env(safe-area-inset-top)",
        }}
      >
        {props.header}
      </header>
      <main
        data-scroll-root
        ref={(el) => props.mainRef?.(el)}
        class={props.mainClass}
        style={{
          flex: "1 1 0%",
          "min-height": 0,
          "overflow-y": "auto",
          "-webkit-overflow-scrolling": "touch",
        }}
      >
        <Show when={props.onRefresh} fallback={props.children}>
          {(onRefresh) => (
            <PullToRefresh
              onRefresh={onRefresh()}
              indicatorClass={props.refreshIndicatorClass}
              ignoreSelector={props.refreshIgnoreSelector}
            >
              {props.children}
            </PullToRefresh>
          )}
        </Show>
      </main>
      <Show when={props.tabbar}>
        {(tabbar) => (
          <div
            class={props.tabbarClass}
            style={{
              "flex-shrink": 0,
              "padding-bottom": "max(2.25rem, calc(env(safe-area-inset-bottom) + 1.25rem))",
            }}
          >
            {tabbar()}
          </div>
        )}
      </Show>
    </div>
  );
}
