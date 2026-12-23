// Shared throwaway Chromium profile helper for e2e scripts.
// Removes each temp profile on ctx.close() and as a fallback on process exit,
// with retries for brief Windows file locks after Chromium shuts down.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const activeDirs = new Set();
let exitHooked = false;

export function removeTempProfile(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // Ignore stubborn OS locks on exit so cleanup never masks the test's exit code.
  }
  if (!fs.existsSync(dir)) activeDirs.delete(dir);
}

function ensureExitHook() {
  if (exitHooked) return;
  exitHooked = true;
  process.on("exit", () => {
    for (const dir of [...activeDirs]) removeTempProfile(dir);
  });
}

export function makeTempProfile(prefix = "rx-e2e-") {
  ensureExitHook();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  activeDirs.add(dir);
  return dir;
}

const defaultLauncher = async (dir, options) => {
  const { chromium } = await import("playwright");
  return chromium.launchPersistentContext(dir, options);
};

export async function launchTempContext(prefix, options, launcher = defaultLauncher) {
  const dir = makeTempProfile(prefix);
  let ctx;
  // about one start in ten comes without the extension's worker on a busy computer: another browser then, once
  const works = async (c) => !options?.args?.some((a) => a.startsWith("--load-extension")) || c.serviceWorkers().length > 0 || c.waitForEvent("serviceworker", { timeout: 25_000 }).then(() => true, () => false);
  try {
    ctx = await launcher(dir, options);
    if (!await works(ctx)) { console.log("No worker after 25 s: another browser."); await ctx.close(); ctx = await launcher(dir, options); }
  } catch (err) {
    removeTempProfile(dir);
    throw err;
  }
  const origClose = ctx.close.bind(ctx);
  ctx.close = async (...args) => {
    try {
      return await origClose(...args);
    } finally {
      removeTempProfile(dir);
    }
  };
  return ctx;
}

/** Adds a style to a live page: `page.evaluate(addCss, css)`. Not addStyleTag: that fails when any script of Roblox breaks the page's security policy at that moment. */
export const addCss = (css) => { document.head.append(Object.assign(document.createElement("style"), { textContent: css })); };
/** Opens a live page, or without `url` loads it again. Now and then Roblox or one of its scripts never answers: it is asked again, at most twice. */
export async function openLive(page, url) {
  for (let left = 2; ; left--) try { return await (url ? page.goto(url, { waitUntil: "domcontentloaded" }) : page.reload({ waitUntil: "domcontentloaded" })); } catch (e) { const cut = /net::ERR_(CONNECTION|NETWORK|HTTP2|QUIC|EMPTY)/.test(e.message); if (!left || !(cut || e.name === "TimeoutError")) throw e; if (cut) await new Promise((r) => setTimeout(r, 8000)); console.log(`  (no answer from Roblox for ${url ?? page.url()}, asked again)`); }
}
