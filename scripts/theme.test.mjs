import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME_MODE,
  THEME_MODES,
  hydrationStep,
  createTheme,
  isThemeMode,
  normalizeThemeMode,
  resolveTheme,
} from "../src/theme.ts";

test("accepts exactly light, dark and system", () => {
  assert.deepEqual([...THEME_MODES], ["light", "dark", "system"]);
  for (const mode of THEME_MODES) assert.equal(isThemeMode(mode), true);
  for (const bad of ["", "LIGHT", "auto", "sepia", null, undefined, 1, {}]) {
    assert.equal(isThemeMode(bad), false);
  }
});

test("unknown stored values fall back to following the system", () => {
  assert.equal(DEFAULT_THEME_MODE, "system");
  assert.equal(normalizeThemeMode("sepia"), "system");
  assert.equal(normalizeThemeMode("dark"), "dark");
});

test("system resolves against the OS; explicit choices win", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("createTheme works without a DOM and remembers the chosen mode in memory only", () => {
  const theme = createTheme({ storageKey: "test.theme" });
  theme.setMode("light");
  assert.equal(theme.mode(), "light");
  assert.equal(theme.resolved(), "light");
  theme.setMode("bogus");
  assert.equal(theme.mode(), "system");
  theme.dispose();
});

test("follow hydrates once, honours an earlier pick and ignores echoes", () => {
  const fresh = { hydrated: false, localPick: false };
  assert.equal(hydrationStep(fresh, undefined), "wait");
  assert.equal(hydrationStep(fresh, "dark"), "adopt");
  assert.equal(hydrationStep(fresh, "light"), "wait");
  assert.equal(hydrationStep(fresh, "dark"), "wait");

  const picked = { hydrated: false, localPick: true };
  assert.equal(hydrationStep(picked, "dark"), "skip");
  assert.equal(hydrationStep(picked, "light"), "wait");
});
