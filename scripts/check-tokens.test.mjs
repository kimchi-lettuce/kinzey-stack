import { test } from "node:test";
import assert from "node:assert/strict";
import { findRawColours } from "./check-tokens.mjs";

const tokensOf = (source) => findRawColours(source).flatMap((hit) => hit.tokens);

test("flags raw palette utilities, including variants and sides", () => {
  const tokens = tokensOf(
    `<div class="text-white/60 hover:bg-sky-500 border-t-white/8 sm:from-emerald-400 ring-rose-500/20">`,
  );
  assert.deepEqual(tokens.sort(), [
    "border-t-white/8",
    "hover:bg-sky-500",
    "ring-rose-500/20",
    "sm:from-emerald-400",
    "text-white/60",
  ]);
});

test("flags arbitrary colour values inside colour utilities", () => {
  const tokens = tokensOf(
    `<p class="text-[#1b1408] bg-[oklch(0.19_0.02_260)] shadow-[inset_0_-1px_0_rgb(255_255_255_/_0.1)]" />`,
  );
  assert.equal(tokens.length, 3);
  assert.ok(tokens.every((t) => t.endsWith("]")));
});

test("leaves semantic tokens and ordinary classes alone", () => {
  assert.deepEqual(
    tokensOf(`<div class="bg-page text-ink/60 border-edge bg-accent/15 hover:bg-ink/5 flex gap-2">`),
    [],
  );
});

test("skips comment-only lines and tests", () => {
  assert.deepEqual(tokensOf(`// never write text-white here`), []);
  assert.deepEqual(tokensOf(`/* bg-sky-500 */`), []);
});

test("tokens-allow exempts its own line and the next one", () => {
  const sameLine = `<div class="bg-black/60" /> {/* tokens-allow: scrim is theme-agnostic */}`;
  assert.deepEqual(tokensOf(sameLine), []);

  const above = `{/* tokens-allow: brand mark */}\n<svg class="fill-white" />`;
  assert.deepEqual(tokensOf(above), []);

  const third = `<svg class="fill-white" />`;
  assert.deepEqual(tokensOf(`${above}\n${third}`), ["fill-white"]);
});

test("reports line numbers", () => {
  const hits = findRawColours(`<div class="text-ink" />\n<div class="text-white" />`);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 2);
});
