# Usage: awk -f diff-read-plan.awk "$DIFF" "$DIFF"  — the file is read twice.
# Prints one "offset limit" per Read call: split at file headers, under the Read cap, lockfiles skipped when a manifest changed.
BEGIN {
  budget = 40000  # bytes plus 8 per line for Read's line numbers; a 77 KB call was refused, 38 KB passed
  lockfile = "(^|/)(pnpm-lock\\.yaml|package-lock\\.json|npm-shrinkwrap\\.json|yarn\\.lock|bun\\.lockb?|Cargo\\.lock|poetry\\.lock|uv\\.lock|Pipfile\\.lock|Gemfile\\.lock|composer\\.lock|go\\.sum)$"
  manifest = "(^|/)(package\\.json|Cargo\\.toml|pyproject\\.toml|Pipfile|Gemfile|composer\\.json|go\\.mod)$"
}

FNR == NR {
  if ($0 ~ /^diff --git /) {
    files++
    start[files] = FNR
    path[files] = $0
    sub(/^diff --git a\/.* b\//, "", path[files])
    if (path[files] ~ manifest) manifestChanged = 1
  }
  cost[FNR] = length($0) + 8
  total = FNR
  next
}

END {
  start[files + 1] = total + 1
  for (file = 1; file <= files; file++) {
    if (path[file] ~ lockfile && manifestChanged) {
      flush()
      print "# skipped " path[file] " (lines " start[file] "-" start[file + 1] - 1 ")"
      continue
    }
    size = 0
    for (line = start[file]; line < start[file + 1]; line++) size += cost[line]
    if (size > budget) {
      flush()
      offset = start[file]
      used = 0
      for (line = start[file]; line < start[file + 1]; line++) {
        if (used + cost[line] > budget && line > offset) {
          print offset, line - offset
          offset = line
          used = 0
        }
        used += cost[line]
      }
      print offset, start[file + 1] - offset
      continue
    }
    if (isOpen && used + size > budget) flush()
    if (!isOpen) {
      offset = start[file]
      used = 0
      isOpen = 1
    }
    used += size
    end = start[file + 1]
  }
  flush()
}

function flush() {
  if (isOpen) {
    print offset, end - offset
    isOpen = 0
  }
}
