#!/usr/bin/env node
// Fails when a component reads a raw palette colour instead of a semantic token.
//
// TOKENS.md says "Never read a raw palette value in a component. Read the
// semantic name." That is a wall, so it lives in code: a screen written with
// `text-ink` / `bg-panel` flips appearance with the token file, while one
// written with `text-white` / `bg-sky-500` has to be migrated by hand the day
// a second appearance arrives.
//
// What is flagged (anywhere in `src/`, tests and generated files skipped):
//   - Tailwind palette utilities: text-white, bg-sky-500/15, border-t-white/8,
//     hover:bg-amber-300, from-emerald-400, ring-rose-500, … (all variants)
//   - Arbitrary colour values in a colour utility: bg-[oklch(...)],
//     text-[#1b1408], shadow-[inset_0_-1px_0_rgb(...)], …
//
// Deliberate exceptions are marked on the line (or the line above) with
// `tokens-allow: <reason>` — a brand mark, a theme-agnostic modal scrim.
//
// Usage: kinzey-check-tokens [--root <dir>] [--json]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PALETTES = [
  "white",
  "black",
  "slate",
  "gray",
  "zinc",
  "neutral",
  "stone",
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
].join("|");

const UTILITIES = [
  "bg",
  "text",
  "border(?:-[trblxyse])?",
  "ring(?:-offset)?",
  "divide",
  "from",
  "to",
  "via",
  "decoration",
  "outline",
  "fill",
  "stroke",
  "accent",
  "caret",
  "shadow",
].join("|");

// Variants: hover:, sm:, focus-visible:, data-[state=open]:, group-hover: …
const VARIANT = "(?:[a-z0-9_-]+:|\\[[^\\]\\n]*\\]:)*";

const PALETTE_UTILITY = new RegExp(
  `(?<![\\w-])${VARIANT}!?(?:${UTILITIES})-(?:${PALETTES})(?:-\\d{2,3})?(?:\\/[\\d.\\[\\]]+)?(?![\\w-])`,
  "g",
);

const ARBITRARY_COLOUR = new RegExp(
  `(?<![\\w-])${VARIANT}!?(?:${UTILITIES})-\\[[^\\]\\n]*(?:#[0-9a-fA-F]{3,8}|oklch\\(|oklab\\(|rgba?\\(|hsla?\\(|color\\()[^\\]\\n]*\\]?`,
  "g",
);

const ALLOW = /tokens-allow/i;

const SKIP_FILE = /(?:\.test|\.spec)\.[cm]?[jt]sx?$|routeTree\.gen\.ts$/;

function isCommentOnly(line) {
  return /^\s*(?:\/\/|\/\*|\*|\{\/\*|<!--)/.test(line);
}

/**
 * Raw palette utilities in one source text. Returns [{ line, text, tokens }].
 * A line carrying `tokens-allow` is exempt, and exempts the next line too, so
 * both an inline trailing comment and a comment above the JSX work.
 */
export function findRawColours(text) {
  const hits = [];
  let allowNext = false;

  text.split("\n").forEach((line, index) => {
    const allowed = allowNext || ALLOW.test(line);
    allowNext = ALLOW.test(line);
    if (allowed) return;
    if (isCommentOnly(line)) return;

    const tokens = new Set();
    for (const pattern of [PALETTE_UTILITY, ARBITRARY_COLOUR]) {
      pattern.lastIndex = 0;
      for (const match of line.matchAll(pattern)) tokens.add(match[0]);
    }
    if (tokens.size > 0) {
      hits.push({
        line: index + 1,
        text: line.trim().slice(0, 160),
        tokens: [...tokens],
      });
    }
  });

  return hits;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name) && !SKIP_FILE.test(full)) out.push(full);
  }
  return out;
}

/** Scan `<root>/src` and return [{ file, hits }] for files with findings. */
export function checkProject(root) {
  const source = path.join(root, "src");
  const results = [];
  for (const file of walk(source)) {
    const hits = findRawColours(fs.readFileSync(file, "utf8"));
    if (hits.length > 0) results.push({ file: path.relative(root, file), hits });
  }
  return results;
}

function usage() {
  console.log(`Usage: kinzey-check-tokens [--root <dir>] [--json]

Fails when src/ uses a raw palette colour (text-white, bg-sky-500, bg-[#fff], …)
instead of a semantic token. Mark a deliberate exception with on the line or
the line above:

    {/* tokens-allow: brand mark */}
    <path fill="..." class="text-white" />   // tokens-allow: brand mark`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    usage();
    return 0;
  }
  const rootFlag = args.indexOf("--root");
  const root = path.resolve(rootFlag >= 0 ? args[rootFlag + 1] : process.cwd());
  const asJson = args.includes("--json");

  if (!fs.existsSync(path.join(root, "src"))) {
    console.error(`No src/ directory under ${root}`);
    return 2;
  }

  const results = checkProject(root);
  const total = results.reduce((sum, r) => sum + r.hits.length, 0);

  if (asJson) {
    console.log(JSON.stringify({ root, total, results }, null, 2));
    return total === 0 ? 0 : 1;
  }

  if (total === 0) {
    console.log("No raw palette colours in src/ — every colour reads a semantic token.");
    return 0;
  }

  console.log(`Raw palette colours in src/ — read a semantic token instead (TOKENS.md):\n`);
  for (const { file, hits } of results) {
    for (const hit of hits) {
      console.log(`  ${file}:${hit.line}  ${hit.tokens.join("  ")}`);
      console.log(`    ${hit.text}`);
    }
  }
  console.log(
    `\n${total} hit(s) in ${results.length} file(s). A deliberate exception is marked` +
      ` with \`tokens-allow: <reason>\` on the line or the line above.`,
  );
  return 1;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) process.exit(main());
