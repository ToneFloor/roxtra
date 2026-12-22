// The tests that write temp files remove every rx-* folder they make: thousands of them had piled up.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("MCP unit tests remove their own rx-* temp folders", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "rx-cleanup-check-"));
  try {
    const left = await Promise.all(["economy", "exp", "key-create", "key-ops", "key-requests", "social"].map((name) => new Promise((done, fail) => {
      const own = join(scratch, name), env = { ...process.env, TEMP: own, TMP: own, TMPDIR: own }; mkdirSync(own); delete env.NODE_TEST_CONTEXT;
      let out = ""; const p = spawn(process.execPath, ["--test", join(import.meta.dirname, `${name}.test.mjs`)], { env });
      p.stdout.on("data", (d) => out += d); p.stderr.on("data", (d) => out += d); p.on("error", fail);
      p.on("close", (code) => code === 0 && /pass\s+[1-9]/.test(out) ? done(readdirSync(own).filter((n) => n.startsWith("rx-"))) : fail(new Error(`${name} failed:\n${out}`)));
    })));
    assert.deepEqual(left.flat(), []);
  } finally { rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }); }
});
