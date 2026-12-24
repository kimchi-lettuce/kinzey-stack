import {
  mountChart,
  type ChartHost,
  type ChartHostOptions,
  type ChartValue,
} from "@tanstack/charts";
import type { JSX } from "@solidjs/web";
import { createEffect, onCleanup, onSettled, untrack } from "solid-js";

/**
 * Props for the stack's chart component: everything TanStack's DOM host takes,
 * plus `class` and `style` for the wrapper element the host mounts into.
 *
 * `definition` is the update boundary. Keep a definition at module scope, or
 * wrap one that captures reactive values in `createMemo` — a new identity on
 * every render rebuilds the chart's scene.
 */
export type ChartProps<
  TDatum = unknown,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
> = ChartHostOptions<TDatum, TXValue, TYValue> & {
  class?: string;
  style?: JSX.CSSProperties;
};

/**
 * TanStack Charts in Solid 2.
 *
 * The published Solid adapter (`@tanstack/charts/solid`) peers on `solid-js
 * ^1.8`; Solid 2 support is still an open PR (TanStack/charts#246). The engine
 * and its DOM host are framework-neutral, so the missing piece is only this
 * glue: mount the host once the element is in the document, push prop changes
 * through `host.update`, destroy on cleanup. Tooltip, focus, keyboard
 * navigation, responsive measurement and animation all live in the host.
 *
 * See DECISIONS.md → "Charts use TanStack Charts through a local Solid 2
 * adapter" for why this exists and when to delete it.
 */
export function Chart<
  TDatum = unknown,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
>(props: ChartProps<TDatum, TXValue, TYValue>): JSX.Element {
  let container: HTMLDivElement | undefined;
  let host: ChartHost<TDatum, TXValue, TYValue> | undefined;

  // Snapshot every host option inside a reactive scope so Solid tracks them.
  // `mountChart` reads plain objects; passing the props proxy itself would read
  // nothing under a tracking scope and could never update.
  const hostOptions = (): ChartHostOptions<TDatum, TXValue, TYValue> => ({
    definition: props.definition,
    ariaLabel: props.ariaLabel,
    ariaDescription: props.ariaDescription,
    className: props.className,
    tabIndex: props.tabIndex,
    idPrefix: props.idPrefix,
    height: props.height,
    width: props.width,
    aspectRatio: props.aspectRatio,
    initialWidth: props.initialWidth,
    onFocusChange: props.onFocusChange,
    onFocusGroupChange: props.onFocusGroupChange,
    onSelect: props.onSelect,
    onRender: props.onRender,
    renderSvg: props.renderSvg,
    measureText: props.measureText,
  });

  // Solid 2 removed `onMount`; `onSettled` runs once the element is in the
  // document, which a host that measures its container needs. The initial
  // options are read untracked: setup is not a tracking scope, and a stray
  // read here would tie the chart's lifetime to whatever it touched.
  onSettled(() => {
    if (!container) return;
    host = mountChart(container, untrack(hostOptions));
  });

  // Props → host.update. The effect also runs before `onSettled` on some
  // flush orders, so the `host?` guard is load-bearing: whichever happens
  // first, `onSettled` mounts with the latest options.
  createEffect(hostOptions, (next) => {
    host?.update(next);
  });

  onCleanup(() => {
    host?.destroy();
    host = undefined;
  });

  // A callback ref, not a variable ref: Solid 2 wires `ref` through
  // `runRefCallback`, and a callback cannot be left holding a stale element.
  return (
    <div
      ref={(el) => {
        container = el;
      }}
      class={props.class}
      style={props.style}
    />
  );
}
