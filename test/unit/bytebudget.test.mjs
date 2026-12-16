// Byte budget for injected scripts (PF1). Builds the chrome extension into a temp folder, then sums what each page's
// manifest content scripts (and CSS) inject (scripts/page-bytes.mjs).
// Breaks when: a new eager import lands in core / coreidle (always-on over 80 KB), or a page bundle grows past its
// measured total + 5% (a heavy module imported statically instead of with import(), or a page group split back up).
// Raise a page's number on purpose only, with the reason in the commit.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pageBytes } from "../../scripts/page-bytes.mjs";

const ALWAYS_ON_MAX = 80 * 1024;
// measured 2026-12-16 after PF1 (bytes, chrome, minified; core + theme.css + coreidle + the page's group bundle)
const MEASURED = {
  home: 144177, game: 212362, profile: 146425, item: 161908, bundle: 148299, catalog: 144970, trades: 128525, avatar: 169263,
  friends: 153486, inventory: 94010, communities: 105898, account: 86412, discover: 132745, transactions: 97075, other: 55850,
};

const out = fs.mkdtempSync(path.join(os.tmpdir(), "rx-budget-"));
try {
  execFileSync(process.execPath, ["build.mjs", "chrome"], { env: { ...process.env, RX_OUT: out }, stdio: "pipe" });
  const pages = pageBytes(path.join(out, "chrome"));
  const kb = (n) => (n / 1024).toFixed(1) + " KB";

  // always-on = what a page with no feature of its own gets
  assert.deepEqual(pages.other.files, ["content/core.js", "content/theme.css", "content/coreidle.js"], "always-on files changed: " + pages.other.files.join(", "));
  assert.ok(pages.other.bytes <= ALWAYS_ON_MAX, `always-on is ${kb(pages.other.bytes)} (max 80 KB): a new eager import into core or coreidle? Load it with import() instead`);

  for (const [page, want] of Object.entries(MEASURED)) {
    const got = pages[page]?.bytes;
    assert.ok(Number.isFinite(got), page + " not measured");
    assert.ok(got <= Math.round(want * 1.05), `${page} page injects ${kb(got)}, budget ${kb(want * 1.05)} (${pages[page].files.join(", ")})`);
    // one group bundle per page: shared modules must not be bundled twice on the same page
    assert.ok(pages[page].files.length <= 4, `${page} page injects ${pages[page].files.length} files`);
  }
  console.log("bytebudget: ok, always-on " + kb(pages.other.bytes) + ", game " + kb(pages.game.bytes));
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
