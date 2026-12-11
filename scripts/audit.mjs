#!/usr/bin/env node
// Finds knowledge that has been copied instead of referenced.
//
// The failure this catches is quiet: a file belongs to the stack, someone copies
// it into an app, both are edited for a while, and then one of them is wrong.
// Nobody notices until an app behaves differently from every other app for a
// reason no decision records.
//
// Two signals:
//   duplicates  — the same file, near-verbatim, in two repos
//   escaping    — a relative markdown link that leaves its repo, so it resolves
//                 on the machine where the stack sits next door and 404s anywhere
//                 else
//
// Usage: node scripts/audit.mjs [--threshold 0.35] [--json]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const threshold = Number(args[args.indexOf("--threshold") + 1]) || 0.35;
const asJson = args.includes("--json");

const dev = path.resolve(import.meta.env?.HOME ?? process.env.HOME, "Developer");
const ROOTS = {
  stack: path.join(dev, "stack"),
  "christ-online": path.join(dev, "christ-online"),
  "life-portal": path.join(dev, "life-portal"),
};

const SKIP = new Set(["node_modules", ".git", "dist", ".output", "_generated", ".verify", ".turbo", "build", ".convex"]);
const EXT = new Set([".md", ".mjs", ".ts", ".tsx", ".js", ".json", ".css"]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXT.has(path.extname(entry.name)) && fs.statSync(full).size < 200_000) out.push(full);
  }
  return out;
}

const words = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
function shingles(text, size = 4) {
  const w = words(text);
  const set = new Set();
  for (let i = 0; i + size <= w.length; i++) set.add(crypto.createHash("md5").update(w.slice(i, i + size).join(" ")).digest("hex"));
  return set;
}
const jaccard = (a, b) => (!a.size || !b.size ? 0 : [...a].filter((x) => b.has(x)).length / new Set([...a, ...b]).size);

const files = {};
for (const [name, root] of Object.entries(ROOTS)) {
  files[name] = walk(root).map((full) => ({ full, rel: path.relative(root, full), text: fs.readFileSync(full, "utf8") }));
  for (const file of files[name]) file.shingles = shingles(file.text);
}

const duplicates = [];
const names = Object.keys(ROOTS);
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    for (const a of files[names[i]]) {
      if (a.shingles.size < 20) continue;
      for (const b of files[names[j]]) {
        if (b.shingles.size < 20) continue;
        const score = jaccard(a.shingles, b.shingles);
        if (score >= threshold) duplicates.push({ score: Number(score.toFixed(2)), a: `${names[i]}/${a.rel}`, b: `${names[j]}/${b.rel}` });
      }
    }
  }
}
duplicates.sort((x, y) => y.score - x.score);

const escaping = [];
for (const [name, root] of Object.entries(ROOTS)) {
  for (const file of files[name].filter((f) => f.rel.endsWith(".md"))) {
    for (const match of file.text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const resolved = path.resolve(path.dirname(file.full), target.split("#")[0]);
      if (!resolved.startsWith(root + path.sep)) escaping.push({ where: `${name}/${file.rel}`, target });
    }
  }
}

// Skills are copied wholesale from Convex's installer, so they would drown the
// file list. Report them once, as a count, rather than sixty pairs.
const skillCopies = {};
for (const [name, root] of Object.entries(ROOTS)) {
  const dir = path.join(root, ".agents", "skills");
  if (!fs.existsSync(dir)) continue;
  skillCopies[name] = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
}

if (asJson) {
  console.log(JSON.stringify({ threshold, duplicates, escaping, skillCopies }, null, 2));
} else {
  const verbatim = duplicates.filter((d) => d.score === 1);
  console.log(`Copied files (>= ${threshold} similar)\n`);
  for (const d of duplicates) console.log(`  ${d.score.toFixed(2)}  ${d.a}\n        ${d.b}`);
  if (!duplicates.length) console.log("  none");
  console.log(`\n${verbatim.length} verbatim copies above, ${duplicates.length - verbatim.length} drifted copies.`);

  const skillNames = Object.keys(skillCopies);
  if (skillNames.length > 0) {
    const counts = skillNames.map((n) => `${n} ${skillCopies[n]}`).join(", ");
    console.log(`\nCopied skills: ${counts}. Linked, not copied, is the intended shape — see skills/README.md.`);
  }

  console.log(`\nMarkdown links that leave their repo (${escaping.length})\n`);
  for (const e of escaping) console.log(`  ${e.where} -> ${e.target}`);
  if (!escaping.length) console.log("  none");
}

process.exit(duplicates.some((d) => d.score === 1) ? 1 : 0);
