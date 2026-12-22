// Verifies the MCP unit tests remove every rx-* temp folder they create.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const FILES = [
  "test/unit/mcp-create-oc.test.mjs",
  "test/unit/mcp-oc.test.mjs",
  "test/unit/mcp-economy.test.mjs",
  "test/unit/mcp-experience.test.mjs",
  "test/unit/mcp-social.test.mjs",
  "test/unit/mcp-ops-key.test.mjs",
];

test("MCP unit tests remove their own rx-* temp directories on exit", () => {
  const scratch = mkdtempSync(join(tmpdir(), "rx-cleanup-check-"));
  try {
    const env = { ...process.env, TEMP: scratch, TMP: scratch, TMPDIR: scratch };
    delete env.NODE_TEST_CONTEXT;
    const leaked = [];
    for (const file of FILES) {
      const r = spawnSync(process.execPath, ["--test", file], { env, encoding: "utf8" });
      assert.equal(r.status, 0, `${file} failed:\n${r.stdout}\n${r.stderr}`);
      assert.match(r.stdout, /pass\s+[1-9]/, `${file} ran no tests:\n${r.stdout}`);
      const left = readdirSync(scratch).filter((n) => n.startsWith("rx-"));
      if (left.length) {
        leaked.push(`${file}: ${left.join(", ")}`);
        for (const name of left) rmSync(join(scratch, name), { recursive: true, force: true, maxRetries: 5 });
      }
    }
    assert.deepEqual(leaked, [], `leaked temp dirs:\n${leaked.join("\n")}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
  }
});
