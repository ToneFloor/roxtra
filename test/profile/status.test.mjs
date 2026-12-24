// The status line of the About text, and the write behind "Edit my status".
// Breaks if: anything but the "s:" line of the user's own About text changes, a text that can't be read or is too long is written, a change made in another
// tab is overwritten, a "no" still writes, or an answer that never came is called saved.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

const { statusFrom, withStatus } = await load("features/profile/statusText.ts");
const { saveStatus } = await load("features/profile/status/statusEdit.ts");

test("reading: the first s: line, plain, 128 letters at most", () => {
  assert.equal(statusFrom("hi\ns: building stuff\r\nbye"), "building stuff");
  for (const none of ["cats: 2", "", undefined, null, 5, "yes:no", "s:"]) assert.equal(statusFrom(none), "");
  assert.equal(statusFrom(`s:${"a".repeat(200)}`).length, 128);
  assert.equal(statusFrom("s:a\u202eb\u0007c"), "abc", "no direction or control characters");
});

test("an emoji is written as it was typed, and the cut takes a whole one", () => {
  // breaks when the marks that make a sign look as it does count as invisible ones: the user's public About text would lose them
  const england = "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
  for (const s of ["\u2764\ufe0f love \u2694\ufe0f", "1\ufe0f\u20e3 Tycoon", `${england} home`]) { assert.equal(withStatus("hello", s), `hello\ns:${s}`); assert.equal(statusFrom(`s:${s}`), s); }
  for (const e of ["\u2764\ufe0f", "\u{1f600}", england]) assert.equal(statusFrom(`s:${"a".repeat(126)} ${e}`), "a".repeat(126));
  assert.equal(statusFrom("s:\u200b\ufe0f \ufe0f\u{e0067}"), "", "nothing to see is nothing");
});

test("reading: an answer about nobody is not kept, so the next look asks again", async () => {
  fakePage(); fakeChrome();
  const { readStatus } = await load("features/profile/statusText.ts"), life = { signal: new AbortController().signal };
  let about = {}; fakeRoblox(() => ({ json: about }));
  await assert.rejects(readStatus(life, 10));
  about = { id: 10, description: "s:hi" };
  assert.equal(await readStatus(life, 10), "hi");
});
test("writing: only that line changes, byte for byte", () => {
  assert.equal(withStatus("hello\r\ns:old\r\n\r\n  world \n", "new\nline"), "hello\r\ns:newline\r\n\r\n  world \n");
  assert.equal(withStatus("s:old\ns:second", "x"), "s:x\ns:second", "a later line that looks the same is the user's own text");
  assert.equal(withStatus("cost", "$& $1"), "cost\ns:$& $1", "never read as a pattern");
  assert.equal(withStatus("", "x"), "s:x");
  assert.equal(withStatus("hello\n", "x"), "hello\ns:x");
  assert.equal(withStatus("hello\ns:old", ""), "hello");
  assert.equal(withStatus("a\ns:old\nb", ""), "a\nb");
  assert.equal(withStatus("s:old\r\nb", " "), "b");
  assert.equal(withStatus("hello", ""), "hello");
  assert.equal(withStatus("a".repeat(996), "x"), "a".repeat(996) + "\ns:x");
  assert.equal(withStatus("a".repeat(997), "x"), null, "one letter over Roblox's limit");
});

let R, text, answer, reads;
const life = { signal: new AbortController().signal }, posts = () => R.filter((q) => q.method === "POST" && q.url.endsWith("/v1/description"));
beforeEach(() => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/users/10/profile"), user = page.el("meta", { name: "user-data" });
  user.dataset = { userid: "10" }; page.head.append(user);
  text = "I like cats\ns:old"; reads = 0; answer = (q) => { text = q.body.description; return { json: {} }; };
  R = fakeRoblox((q) => {
    if (q.url.endsWith("/users/authenticated")) return { json: { id: 10 } };
    if (q.method === "POST") return answer(q);
    reads++; return typeof text === "string" ? { json: { description: text } } : text;
  });
});
const yes = async () => true;

test("one write with the whole text, after a yes that saw it", async () => {
  let shown = "";
  assert.deepEqual(await saveStatus(life, 10, "gone fishing", async (t) => { shown = t; assert.equal(posts().length, 0); return true; }), { ok: true, status: "gone fishing" });
  assert.equal(shown, "I like cats\ns:gone fishing");
  assert.deepEqual(posts().map((q) => q.body), [{ description: shown }]);
});
test("no: nothing is written", async () => { assert.equal(await saveStatus(life, 10, "x", async () => false), null); assert.equal(posts().length, 0); });
test("an About text that can't be read is never written", async () => {
  for (const bad of [{ status: 500 }, { json: {} }, { json: { description: null } }]) { text = bad; const r = await saveStatus(life, 10, "x", yes); assert.equal(r.ok, false); }
  assert.equal(posts().length, 0);
});
test("changed in another tab while the question was open: not overwritten", async () => {
  const r = await saveStatus(life, 10, "x", async () => { text = "a new bio"; return true; });
  assert.equal(r.ok, false); assert.equal(posts().length, 0); assert.equal(text, "a new bio");
});
test("too long: refused before the question", async () => {
  text = "a".repeat(999); let asked = false;
  assert.equal((await saveStatus(life, 10, "x", async () => { asked = true; return true; })).ok, false);
  assert.equal(asked || posts().length > 0, false);
});
test("two tabs save at once: one writes, the other says so", async () => {
  const other = await load("features/profile/status/statusEdit.ts"), held = Promise.withResolvers(), begun = Promise.withResolvers();
  answer = async (q) => { begun.resolve(); await held.promise; text = q.body.description; return { json: {} }; };
  const first = saveStatus(life, 10, "first", yes); await begun.promise;
  const second = await other.saveStatus(life, 10, "second", yes);
  held.resolve(); assert.equal((await first).ok, true);
  assert.equal(second.ok, false); assert.match(second.text, /still running\. Nothing was changed/);
  assert.deepEqual(posts().map((q) => q.body.description), ["I like cats\ns:first"]);
});
test("a status longer than we show, not edited: nothing is cut and nothing is sent", async () => {
  const old = text = `Bio\ns:${"a".repeat(128)}KEEP`; let asked = false;
  assert.equal((await saveStatus(life, 10, statusFrom(old), async () => { asked = true; return true; })).ok, true);
  assert.deepEqual([text, asked, posts().length], [old, false, 0]);
});
test("no answer is not called saved, and is not sent again", async () => {
  answer = () => "lost";
  const r = await saveStatus(life, 10, "x", yes);
  assert.equal(r.ok, false); assert.match(r.text, /may have worked/); assert.equal(posts().length, 1);
});
test("the window closed meanwhile: told as it went, and before the question nothing is said", async () => {
  // breaks when a save that never left is called refused by Roblox, or one that went through is not said
  const at = async (n) => { // closed while request n is on its way: 1 the text, 2 the text again after the yes, 3 who is logged in, 4 the save
    const c = new AbortController(); text = "I like cats"; let seen = 0;
    R = fakeRoblox((q) => { if (++seen === n) c.abort(); return q.url.endsWith("/users/authenticated") ? { json: { id: 10 } } : q.method === "POST" ? answer(q) : { json: { description: text } }; });
    const r = await saveStatus(c, 10, "x", yes); return [r && (r.text ?? r.status), posts().length];
  };
  const never = ["The window closed before your status was saved. Nothing was changed.", 0];
  assert.deepEqual([await at(1), await at(2), await at(3), await at(4)], [[null, 0], never, never, ["x", 1]]);
});
test("another account signed in meanwhile: not sent", async () => {
  R = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? { json: { id: 11 } } : { json: { description: "their text" } });
  assert.equal((await saveStatus(life, 10, "x", yes)).ok, false); assert.equal(posts().length, 0);
});
