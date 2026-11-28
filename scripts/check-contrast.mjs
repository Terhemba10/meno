// WCAG AA contrast check for Meno's design tokens in BOTH themes.
// Reads src/app/globals.css (the single source of truth) and fails if any
// text/background pair drops below 4.5:1 (3:1 for non-text UI like dots/focus).
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

function block(selector) {
  const re = new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([\\s\\S]*?)\\n\\}`);
  const m = css.match(re);
  if (!m) throw new Error(`No ${selector} block`);
  const vars = {};
  for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars[k] = v;
  return vars;
}

function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

// [foreground, background, minimum]
const TEXT = 4.5, UI = 3;
const pairs = [
  ["fg", "bg", TEXT], ["fg", "surface", TEXT], ["fg", "surface-2", TEXT],
  ["muted", "bg", TEXT], ["muted", "surface", TEXT], ["muted", "surface-2", TEXT],
  ["accent-fg", "accent", TEXT], ["accent-fg", "accent-hover", TEXT],
  ["accent", "surface", TEXT], ["accent-soft-fg", "accent-soft", TEXT],
  ["sidebar-fg", "sidebar", TEXT], ["sidebar-fg", "sidebar-active", TEXT], ["sidebar-fg", "sidebar-hover", TEXT],
  ["sidebar-muted", "sidebar", TEXT],
  ["watch-fg", "watch-bg", TEXT], ["watch-fg", "surface", TEXT],
  ["wait-fg", "wait-bg", TEXT], ["wait-fg", "surface", TEXT],
  ["ok-fg", "ok-bg", TEXT], ["ok-fg", "surface", TEXT],
  ["bad-fg", "bad-bg", TEXT], ["bad-fg", "surface", TEXT],
  ["idle-fg", "idle-bg", TEXT], ["count-fg", "count-bg", TEXT],
  ["watch-dot", "sidebar", UI], ["wait-dot", "sidebar", UI], ["ok-dot", "sidebar", UI],
  ["ring", "surface", UI], ["ring", "bg", UI],
  ["chart-1", "surface", UI], ["chart-2", "surface", UI], ["chart-max", "surface", UI], ["chart-min", "surface", UI],
];

let failed = 0;
for (const theme of [":root", ".dark"]) {
  const t = block(theme);
  console.log(`\n${theme === ":root" ? "LIGHT" : "DARK"} theme`);
  for (const [f, b, min] of pairs) {
    if (!t[f] || !t[b]) { console.log(`  ? missing --${f} or --${b}`); failed++; continue; }
    const r = ratio(t[f], t[b]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${r.toFixed(2).padStart(5)}:1  --${f} on --${b} (min ${min})`);
  }
}
console.log(failed ? `\n${failed} pair(s) failed` : "\nAll pairs pass WCAG AA");
process.exit(failed ? 1 : 0);
