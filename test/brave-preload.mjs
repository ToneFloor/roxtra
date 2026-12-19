// Run any e2e suite in real Brave instead of Playwright's bundled Chromium:
//   RX_BROWSER=brave node --import ./test/brave-preload.mjs test/e2e-<name>.mjs
// (or set NODE_OPTIONS="--import ./test/brave-preload.mjs"). It patches playwright's chromium launchers once, before the
// suite imports them, to add Brave's executablePath. A fresh test profile is still used (never the owner's real one),
// so the run is logged out and everything else in the suite (mocks, extension loading) is unchanged.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const want = (process.env.RX_BROWSER || "").toLowerCase();
if (want === "brave") {
  const candidates = [
    process.env.BRAVE_PATH,
    "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
    path.join(process.env.LOCALAPPDATA || "", "BraveSoftware/Brave-Browser/Application/brave.exe"),
    "/usr/bin/brave-browser",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  ].filter(Boolean);
  const exe = candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  if (!exe) throw new Error("RX_BROWSER=brave but Brave was not found; set BRAVE_PATH");
  const patch = (name) => {
    const orig = chromium[name].bind(chromium);
    chromium[name] = (...args) => {
      // launch(options) or launchPersistentContext(userDataDir, options)
      const i = name === "launchPersistentContext" ? 1 : 0;
      const opts = { ...(args[i] || {}) };
      if (!opts.executablePath) opts.executablePath = exe;
      delete opts.channel; // a channel would override executablePath
      args[i] = opts;
      return orig(...args);
    };
  };
  patch("launch");
  patch("launchPersistentContext");
  process.env.RX_BROWSER_USED = exe;
  console.log(`[brave-preload] using ${exe}`);
}
