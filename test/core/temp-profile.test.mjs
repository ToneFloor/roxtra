// Verifies throwaway Chromium profile cleanup (test/temp-profile.mjs) and guards
// against e2e scripts leaking mkdtempSync profiles without cleanup.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openBrowser } from "../browser.mjs";
import { launchTempContext, makeTempProfile, removeTempProfile } from "../temp-profile.mjs";

const testDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 1. launchTempContext creates a temp dir and removes it on ctx.close()
let seenDir = "";
let closed = false;
const ctx = await launchTempContext("rx-unit-close-", { headless: true }, async (dir, opts) => {
  seenDir = dir;
  assert.equal(opts.headless, true);
  assert.ok(fs.existsSync(dir), "profile dir should exist while context is open");
  fs.writeFileSync(path.join(dir, "Preferences"), "{}");
  return { close: async () => { closed = true; } };
});
await ctx.close();
assert.equal(closed, true);
assert.equal(fs.existsSync(seenDir), false, "profile dir should be removed after ctx.close()");

// 2. launchTempContext removes the temp dir even when ctx.close() rejects
let throwCloseDir = "";
const ctxFailClose = await launchTempContext("rx-unit-closeerr-", {}, async (dir) => {
  throwCloseDir = dir;
  return { close: async () => { throw new Error("close boom"); } };
});
await assert.rejects(() => ctxFailClose.close(), /close boom/);
assert.equal(fs.existsSync(throwCloseDir), false, "profile dir should be removed even if ctx.close() throws");

// 3. launchTempContext removes the temp dir if launching Chromium fails
let launchErrDir = "";
await assert.rejects(
  () => launchTempContext("rx-unit-launcherr-", {}, async (dir) => {
    launchErrDir = dir;
    throw new Error("launch boom");
  }),
  /launch boom/
);
assert.equal(fs.existsSync(launchErrDir), false, "profile dir should be removed if launcher throws");

// 4. makeTempProfile removes the temp dir on early process.exit(1) without ctx.close()
const helperUrl = pathToFileURL(path.join(testDir, "temp-profile.mjs")).href;
const childCode = `import { makeTempProfile } from ${JSON.stringify(helperUrl)};
const d = makeTempProfile("rx-unit-exit-");
process.stdout.write(d);
process.exit(1);`;
let exitDir = "";
try {
  execFileSync(process.execPath, ["--input-type=module", "-e", childCode], { encoding: "utf8" });
  assert.fail("child should have exited with status 1");
} catch (err) {
  assert.equal(err.status, 1);
  exitDir = (err.stdout ?? "").trim();
}
assert.ok(exitDir.includes("rx-unit-exit-"), `expected temp profile path, got: ${exitDir}`);
assert.equal(fs.existsSync(exitDir), false, "profile dir should be removed on process.exit(1)");

// 5. removeTempProfile is idempotent on missing paths
removeTempProfile(exitDir);

// 6. Static guard: no browser script in test/ (including subfolders) may pass mkdtempSync to launchPersistentContext without cleanup
const leaking = [];
function walkMjs(dir, rel = "") {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const subRel = rel ? `${rel}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) { walkMjs(full, subRel); continue; }
    if (!ent.name.endsWith(".mjs") || subRel === "temp-profile.mjs") continue;
    const src = fs.readFileSync(full, "utf8");
    if (!src.includes("launchPersistentContext")) continue;
    if (!src.includes("mkdtemp")) continue;
    const hasCleanup = /\brmSync\b|\brm\s*\(|\brmdir\b|\bremoveTempProfile\b/.test(src);
    if (!hasCleanup) leaking.push(subRel);
  }
}
walkMjs(testDir);
assert.deepEqual(leaking, [], `e2e scripts leak Chromium temp profiles: ${leaking.join(", ")}`);

// 7. openBrowser closes context and removes temp profile when waitForEvent("serviceworker") rejects
let swErrDir = "";
let swErrClosed = false;
await assert.rejects(
  () => openBrowser({
    launch: async (dir) => {
      swErrDir = dir;
      fs.writeFileSync(path.join(dir, "Local State"), "{}");
      return {
        serviceWorkers: () => [],
        waitForEvent: async () => { throw new Error("serviceworker timeout"); },
        close: async () => { swErrClosed = true; },
      };
    },
  }),
  /serviceworker timeout/
);
const swLeaked = fs.existsSync(swErrDir);
if (swLeaked) removeTempProfile(swErrDir);
assert.equal(swErrClosed, true, "openBrowser should close context when serviceworker wait fails");
assert.equal(swLeaked, false, "openBrowser should remove temp profile when serviceworker wait fails");

// 8. openBrowser closes context and removes temp profile when post-launch setup throws
let setupErrDir = "";
let setupErrClosed = false;
await assert.rejects(
  () => openBrowser({
    launch: async (dir) => {
      setupErrDir = dir;
      fs.writeFileSync(path.join(dir, "Local State"), "{}");
      return {
        serviceWorkers: () => [{ evaluate: async () => { throw new Error("migration boom"); } }],
        close: async () => { setupErrClosed = true; },
      };
    },
  }),
  /migration boom/
);
const setupLeaked = fs.existsSync(setupErrDir);
if (setupLeaked) removeTempProfile(setupErrDir);
assert.equal(setupErrClosed, true, "openBrowser should close context when setup fails");
assert.equal(setupLeaked, false, "openBrowser should remove temp profile when setup fails");

// 9. all-on.browser.mjs wraps openBrowser() in try/finally so b.close() runs even if setup throws
const allOnSrc = fs.readFileSync(path.join(testDir, "all-on.browser.mjs"), "utf8");
assert.match(allOnSrc, /finally\s*\{[^}]*\bb\.close\(\)/, "all-on.browser.mjs must close its browser in a finally block");

console.log("e2e-profile-cleanup: ok");
