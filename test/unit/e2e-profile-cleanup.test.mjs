// Verifies throwaway Chromium profile cleanup (test/temp-profile.mjs) and guards
// against e2e scripts leaking mkdtempSync profiles without cleanup.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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

// 6. Static guard: no browser script in test/ may pass mkdtempSync to launchPersistentContext without cleanup
const leaking = [];
for (const name of fs.readdirSync(testDir).sort()) {
  if (!name.endsWith(".mjs") || name === "temp-profile.mjs") continue;
  const src = fs.readFileSync(path.join(testDir, name), "utf8");
  if (!src.includes("launchPersistentContext")) continue;
  if (!src.includes("mkdtemp")) continue;
  const hasCleanup = /\brmSync\b|\brm\s*\(|\brmdir\b|\bremoveTempProfile\b/.test(src);
  if (!hasCleanup) leaking.push(name);
}
assert.deepEqual(leaking, [], `e2e scripts leak Chromium temp profiles: ${leaking.join(", ")}`);

console.log("e2e-profile-cleanup: ok");
