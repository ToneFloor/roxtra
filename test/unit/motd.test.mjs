// Retro Home greeting: message parsing, placeholders, the no-repeat pick, and the build-time check of messages/motd.txt.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
import { buildMotd, MOTD_FILE } from "../../scripts/motd.mjs";
const out = await esbuild.build({ entryPoints: ["src/shared/motd.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── parsing ──
{
  const r = m.parseMotd("# header\n\n  Hello {name}!  \n\\#1 noob\nhello {NAME}\nHello {name}!\nHELLO {name}!\r\nTabs\tand  spaces\u0007\u200b here\n   # indented comment");
  assert.deepEqual(r.messages, ["Hello {name}!", "#1 noob", "Tabs and spaces here"], "comments, blanks, \\# escape, control chars, whitespace, dedupe");
  assert.equal(r.dupes, 2, "case-insensitive duplicates dropped");
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].line, 5);
  assert.match(r.errors[0].reason, /unknown placeholder \{NAME\}/);
}
{
  const long = "x".repeat(m.MOTD_MAX + 1);
  const r = m.parseMotd(`ok\n${"y".repeat(m.MOTD_MAX)}\n${long}\nbad { brace\nbad } brace\n{time} {displayName} {username}`);
  assert.deepEqual(r.messages, ["ok", "y".repeat(m.MOTD_MAX), "{time} {displayName} {username}"]);
  assert.deepEqual(r.errors.map((e) => e.line), [3, 4, 5]);
  assert.match(r.errors[0].reason, /longer than 140/);
  assert.match(r.errors[1].reason, /stray/);
  assert.equal(m.parseMotd("😀".repeat(140)).errors.length, 0, "length counts characters, not UTF-16 units");
  assert.deepEqual(m.parseMotd(undefined).messages, []);
  assert.deepEqual(m.parseMotd("\u0001\u0002\n#only comments").messages, [], "a line of only control characters is blank");
}

// ── placeholders ──
assert.equal(m.timeGreeting(5), "Good morning");
assert.equal(m.timeGreeting(11), "Good morning");
assert.equal(m.timeGreeting(12), "Good afternoon");
assert.equal(m.timeGreeting(17), "Good afternoon");
assert.equal(m.timeGreeting(18), "Good evening");
assert.equal(m.timeGreeting(2), "Good evening", "night owls get evening");
const ctx = { displayName: "Builder Bob", username: "bob_builds", hour: 9 };
assert.equal(m.fillMessage("{time}, {name}! (@{username}, {displayName})", ctx), "Good morning, Builder Bob! (@bob_builds, Builder Bob)");
assert.equal(m.fillMessage("Hi {name} {name}", ctx), "Hi Builder Bob Builder Bob", "every occurrence");
assert.equal(m.fillMessage("Hi {name}, @{username}", { displayName: "", username: "u1", hour: 20 }), "Hi u1, @u1", "missing display name falls back");
assert.equal(m.fillMessage("Hi {name}", { displayName: "", username: "", hour: 20 }), "Hi friend");
assert.equal(m.fillMessage("Hi {name}", { displayName: "$& $1 {time}", username: "", hour: 20 }), "Hi $& $1 {time}", "names are inserted literally, never re-expanded");
assert.equal(m.usesName("{time}!"), false);
assert.equal(m.usesName("Hi {username}"), true);
assert.equal(m.usesName("Hi {displayName}"), true);

// ── pool ──
const B = ["A", "B", "C"];
assert.deepEqual(m.messagePool("builtin", B, "mine1"), B);
assert.deepEqual(m.messagePool("mine", B, "# c\nmine1\n\nmine2\n" + "z".repeat(200)), ["mine1", "mine2"], "own list: bad lines skipped");
assert.deepEqual(m.messagePool("both", B, "a\nmine"), ["a", "mine", "B", "C"], "both: merged without duplicates");
assert.deepEqual(m.messagePool("none", B, "mine"), []);
assert.deepEqual(m.messagePool("mine", B, ""), []);

// ── no-repeat pick ──
assert.equal(m.pickMessage([], null), null);
assert.equal(m.pickMessage(["only"], "only"), "only", "a one-message pool may repeat");
for (const r of [0, 0.34, 0.5, 0.67, 0.99999]) assert.notEqual(m.pickMessage(B, "B", () => r), "B", `never the last one (rand ${r})`);
assert.equal(m.pickMessage(B, "gone", () => 0.99999), "C", "a last message no longer in the pool does not restrict");
{
  let last = null; const seen = new Set();
  for (let i = 0; i < 500; i++) { const p = m.pickMessage(B, last); assert.notEqual(p, last); seen.add(p); last = p; }
  assert.equal(seen.size, 3, "every message is reachable");
}

// ── build-time check of messages/motd.txt ──
{
  const text = fs.readFileSync(MOTD_FILE, "utf8");
  const { messages } = await buildMotd(text);
  assert.ok(messages.length >= 150, `built-in list has ${messages.length} messages (want >= 150)`);
  for (const msg of messages) assert.ok([...msg].length <= 140 && !/[\u0000-\u001f]/.test(msg), msg);
  assert.match(text.split("\n").slice(0, 25).join("\n"), /\{name\}[\s\S]*\{time\}/, "the header explains the placeholders");
  assert.ok(/commit/i.test(text) && /rebuild/i.test(text), "the header says add a line, commit, rebuild");
  // nothing unfriendly slips in (a coarse guard, not a filter)
  for (const msg of messages) assert.doesNotMatch(msg, /\b(hell|damn|crap|stupid|idiot|kill yourself|sex|drugs?)\b/i, msg);
  await assert.rejects(buildMotd("ok\nHello {nmae}\n" + "x".repeat(141), "motd.txt"), (e) => {
    assert.match(e.message, /motd\.txt: 2 bad line\(s\)/);
    assert.match(e.message, /motd\.txt:2: unknown placeholder \{nmae\}/);
    assert.match(e.message, /motd\.txt:3: longer than 140/);
    return true;
  });
  await assert.rejects(buildMotd("# only comments\n\n"), /no messages found/);
}
console.log("motd: ok");
