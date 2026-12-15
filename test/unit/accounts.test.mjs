// Account switcher pure logic: model, validation, redaction, reorder, WebCrypto lock, export/import.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const js = (await esbuild.build({ entryPoints: ["src/shared/accounts.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const A = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const ck = (tag) => "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + tag.repeat(60);
const C1 = ck("A1b2"), C2 = ck("Z9y8"), C3 = ck("Q7w6");
const info = (n) => ({ userId: n, name: "user" + n, displayName: "User " + n, avatar: "https://tr.rbxcdn.com/abc/150/150/AvatarHeadshot/Png" });

// ── cookie validation ──
assert.equal(A.checkCookie(C1).ok, true);
assert.equal(A.checkCookie("  " + C1 + "  ").value, C1, "trims");
assert.equal(A.checkCookie(".ROBLOSECURITY=" + C1 + "; Path=/; HttpOnly").value, C1, "accepts name=value and cuts the attributes");
assert.equal(A.checkCookie('"' + C1 + '"').value, C1, "strips quotes");
for (const bad of ["", "   ", null, undefined, 5, "short", "a b " + C1, C1 + "\n" + C1, "x".repeat(59), "x".repeat(5000), C1.replace("A1b2", "A1,\\"), "a;b" .repeat(0) + "x y" + C1])
  assert.equal(A.checkCookie(bad).ok, false, "rejects " + String(bad).slice(0, 20));
// the check can fail: an empty / spacey value must never pass
assert.notEqual(A.checkCookie("hello world").ok, true);

// ── cleaners ──
assert.equal(A.cleanLabel("  Main \n <b>acc</b>  "), "Main b acc /b", "no markup characters, whitespace collapsed");
assert.equal(A.cleanLabel("x".repeat(100)).length, 24);
assert.equal(A.cleanLabel(5), "");
assert.equal(A.cleanColor("#AABBCC"), "#aabbcc");
assert.notEqual(A.cleanColor("red"), "red");
assert.match(A.cleanColor("url(x)", 2), /^#[0-9a-f]{6}$/);
assert.equal(A.safeAvatarUrl("https://tr.rbxcdn.com/x/150/150/y"), "https://tr.rbxcdn.com/x/150/150/y");
for (const u of ["http://tr.rbxcdn.com/x", "https://evil.com/x", "https://rbxcdn.com.evil.com/x", "javascript:alert(1)", "", null, "https://x.rbxcdn.com.attacker.io/a"]) assert.equal(A.safeAvatarUrl(u), "", String(u));

// ── Secret + redaction: the cookie never reaches a log ──
const s = new A.Secret(C1);
assert.equal(s.reveal(), C1);
for (const out of [JSON.stringify(s), String(s), `${s}`, JSON.stringify({ a: s }), s + ""]) assert.ok(!out.includes("WARNING") && !out.includes("A1b2"), "Secret leaked: " + out.slice(0, 40));
const acct = A.makeAccount(info(11), { cookie: C1 }, 0);
const red = A.redact(acct);
assert.ok(!("cookie" in red) && !("enc" in red));
assert.ok(!JSON.stringify(red).includes("A1b2") && !JSON.stringify(red).includes("WARNING"), "redact() output has no session");
assert.equal(red.hasSession, true);
assert.ok(JSON.stringify(acct).includes("A1b2"), "(control) the raw record does carry it, so redact is doing real work");
const store = { v: 1, accounts: [acct] };
assert.ok(!JSON.stringify(A.redactAll(store)).includes("A1b2"));
// scrub: nested objects, errors and strings (what the worker logs)
const dirty = { who: "x", cookie: C1, deep: { list: [C1, "ok"], enc: { iv: "aaa", ct: "bbb" }, note: "failed for " + C1 + " badly" }, err: new Error("boom " + C1), sec: s };
const cleaned = JSON.stringify(A.scrub(dirty));
assert.ok(!cleaned.includes("A1b2") && !cleaned.includes("WARNING") && !cleaned.includes("aaa"), "scrub left a secret: " + cleaned);
assert.ok(cleaned.includes("who") && cleaned.includes("ok"), "scrub keeps harmless data");
assert.ok(!String(A.scrub(new Error("bad " + C2))).includes("Z9y8"));
assert.ok(JSON.stringify(A.scrub("a short normal sentence about 12345")).includes("sentence"));

// ── store model ──
const norm = A.normalizeStore({ v: 1, accounts: [
  { ...acct },
  { ...acct, id: "other00001", userId: 11 },                               // duplicate user id
  { ...acct, id: "bad id!", userId: 12 },                                  // bad local id
  { ...acct, id: "nosession1", userId: 13, cookie: undefined },             // no session at all
  { ...acct, id: "badcookie1", userId: 14, cookie: "has space " + C1 },     // invalid cookie
  { ...acct, id: "negative01", userId: -3 },
  { ...acct, id: "okaccount2", userId: 15, cookie: C2, avatar: "https://evil.com/a.png", color: "javascript:1", label: "<img onerror=1>" },
  "junk", null,
] });
assert.deepEqual(norm.accounts.map((a) => a.userId), [11, 15], "only well-formed, unique accounts survive");
assert.equal(norm.accounts[1].avatar, "", "off-site avatar dropped");
assert.match(norm.accounts[1].color, /^#[0-9a-f]{6}$/);
assert.ok(!norm.accounts[1].label.includes("<"));
assert.deepEqual(A.normalizeStore(null), { v: 1, accounts: [] });
assert.equal(A.normalizeStore({ accounts: Array.from({ length: 40 }, (_, i) => ({ ...acct, id: "acc" + String(i).padStart(7, "0"), userId: 100 + i })) }).accounts.length, A.MAX_ACCOUNTS, "capped");

// upsert: same user refreshes in place (keeps label, colour, position); a different user appends; the cap blocks
let st = { v: 1, accounts: [] };
let r = A.upsert(st, A.makeAccount(info(1), { cookie: C1 }, 0)); assert.equal(r.action, "added"); st = r.store;
r = A.upsert(st, A.makeAccount(info(2), { cookie: C2 }, 1)); st = r.store;
st = A.patchAccount(st, st.accounts[0].id, { label: "Main", color: "#112233" });
r = A.upsert(st, { ...A.makeAccount({ ...info(1), displayName: "Renamed" }, { cookie: C3 }, 5) });
assert.equal(r.action, "updated"); assert.equal(r.store.accounts.length, 2);
assert.equal(r.store.accounts[0].cookie, C3, "session refreshed"); assert.equal(r.store.accounts[0].label, "Main"); assert.equal(r.store.accounts[0].color, "#112233");
assert.equal(r.store.accounts[0].displayName, "Renamed"); assert.equal(r.store.accounts[0].userId, 1);
st = r.store;
let full = { v: 1, accounts: [] };
for (let i = 0; i < A.MAX_ACCOUNTS; i++) full = A.upsert(full, A.makeAccount(info(500 + i), { cookie: C1 }, i)).store;
assert.equal(A.upsert(full, A.makeAccount(info(999), { cookie: C1 }, 0)).ok, false, "13th account refused");

// patch only touches the chosen account; bad colour falls back
const p = A.patchAccount(st, st.accounts[1].id, { label: "Alt", color: "nope" });
assert.equal(p.accounts[1].label, "Alt"); assert.match(p.accounts[1].color, /^#[0-9a-f]{6}$/); assert.equal(p.accounts[0].label, "Main");

// remove wipes the record AND its session
const gone = A.removeAccount(st, st.accounts[0].id);
assert.equal(gone.accounts.length, 1);
assert.ok(!JSON.stringify(gone).includes("A1b2") && !JSON.stringify(gone).includes(C3), "removed account leaves no session behind");
assert.equal(A.removeAccount(st, "nope").accounts.length, 2);

// ── reorder ──
assert.deepEqual(A.reorder([1, 2, 3, 4], 0, 2), [2, 3, 1, 4]);
assert.deepEqual(A.reorder([1, 2, 3, 4], 3, 0), [4, 1, 2, 3]);
assert.deepEqual(A.reorder([1, 2, 3], 1, 99), [1, 3, 2], "clamped");
assert.deepEqual(A.reorder([1, 2, 3], 1, -5), [2, 1, 3]);
assert.deepEqual(A.reorder([1, 2, 3], 7, 0), [1, 2, 3], "bad index = no change");
const orig = [1, 2, 3]; A.reorder(orig, 0, 2); assert.deepEqual(orig, [1, 2, 3], "input not mutated");
const ids = st.accounts.map((a) => a.id);
assert.deepEqual(A.moveAccount(st, ids[0], 1).accounts.map((a) => a.id), [ids[1], ids[0]]);
assert.deepEqual(A.moveAccount(st, ids[0], -1).accounts.map((a) => a.id), ids, "first account cannot move up");
assert.deepEqual(A.moveAccount(st, "zzz", 1), st);
// the check can fail: a no-op reorder would leave the order unchanged
assert.notDeepEqual(A.moveAccount(st, ids[0], 1).accounts.map((a) => a.id), ids);

// ── passphrase rules ──
assert.ok(A.passphraseProblem("short")); assert.ok(A.passphraseProblem("        ")); assert.ok(A.passphraseProblem(null));
assert.equal(A.passphraseProblem("correct horse battery"), null);

// ── WebCrypto lock ──
assert.ok(A.PBKDF2_ITER >= 310_000, "iteration count must stay at or above the OWASP floor for PBKDF2-SHA256");
const { lock, key } = await A.makeLock("correct horse battery", 2000);
assert.equal(lock.iter, 2000); assert.ok(lock.salt && lock.check.ct);
assert.equal(await A.unlockKey(lock, "correct horse battery"), key, "right passphrase gives the same key");
assert.equal(await A.unlockKey(lock, "correct horse batterY"), null, "WRONG passphrase is rejected");
assert.equal(await A.unlockKey(lock, ""), null);
// round trip of text
const blob = await A.encryptText(key, C1, "acc1");
assert.ok(!JSON.stringify(blob).includes("A1b2") && !JSON.stringify(blob).includes("WARNING"), "ciphertext hides the cookie");
assert.equal(await A.decryptText(key, blob, "acc1"), C1);
const blob2 = await A.encryptText(key, C1, "acc1"); assert.notEqual(blob.iv, blob2.iv, "fresh IV every time"); assert.notEqual(blob.ct, blob2.ct);
// decrypt FAILS with the wrong key, a wrong aad (blob moved to another account) and a flipped byte
const wrong = await A.deriveKey("another passphrase", lock.salt, 2000);
await assert.rejects(() => A.decryptText(wrong, blob, "acc1"), /wrong passphrase/, "wrong key");
await assert.rejects(() => A.decryptText(key, blob, "acc2"), /wrong passphrase/, "blob bound to its account");
const raw = A.unb64(blob.ct); raw[3] ^= 1;
await assert.rejects(() => A.decryptText(key, { iv: blob.iv, ct: A.b64(raw) }, "acc1"), /wrong passphrase/, "tampered ciphertext");
// whole-store lock / open / unlock
const plain = { v: 1, accounts: [A.makeAccount(info(1), { cookie: C1 }, 0), A.makeAccount(info(2), { cookie: C2 }, 1)] };
const locked = await A.lockAccounts(plain, key, lock);
assert.ok(locked.lock && locked.accounts.every((a) => a.enc && !a.cookie));
assert.ok(!JSON.stringify(locked).includes("A1b2") && !JSON.stringify(locked).includes("Z9y8") && !JSON.stringify(locked).includes("WARNING"), "locked store holds no plain session");
assert.deepEqual(A.normalizeStore(locked).accounts.length, 2, "locked store passes normalizeStore");
const opened = await A.openAccounts(locked, key);
assert.equal(opened.get(plain.accounts[0].id).reveal(), C1); assert.equal(opened.get(plain.accounts[1].id).reveal(), C2);
await assert.rejects(() => A.openAccounts(locked, wrong), /wrong passphrase/);
const back = A.unlockedStore(locked, opened);
assert.equal(back.lock, undefined); assert.equal(back.accounts[0].cookie, C1); assert.ok(!back.accounts[0].enc);
// locking an already-partly-locked store does not double encrypt
const again = await A.lockAccounts(locked, key, lock); assert.deepEqual(again.accounts.map((a) => a.enc), locked.accounts.map((a) => a.enc));

// ── export / import ──
const entries = plain.accounts.map((a, i) => ({ account: a, cookie: i ? C2 : C1 }));
const file = A.exportJson(entries, 1_700_000_000_000);
const parsed = JSON.parse(file);
assert.equal(parsed.format, "roxtra-accounts"); assert.match(parsed.warning, /plain text/); assert.ok(file.includes(C1), "(control) the export does carry sessions: that is why the UI makes you confirm");
const back2 = A.parseImport(file);
assert.equal(back2.ok, true); assert.deepEqual(back2.items.map((i) => [i.info.userId, i.cookie]), [[1, C1], [2, C2]]);
assert.equal(back2.skipped, 0);
assert.equal(A.parseImport("not json").ok, false);
assert.equal(A.parseImport(JSON.stringify({ format: "other", accounts: [] })).ok, false);
assert.equal(A.parseImport(JSON.stringify({ format: "roxtra-accounts", accounts: [] })).ok, false, "empty file is refused");
const mixed = A.parseImport(JSON.stringify({ format: "roxtra-accounts", accounts: [
  { userId: 7, name: "ok", cookie: C1 }, { userId: 7, name: "dup", cookie: C2 }, { userId: 8, name: "badcookie", cookie: "nope" }, { userId: -1, cookie: C1 }, "junk",
  { userId: 9, name: "evil", displayName: "x", avatar: "https://evil.com/a.png", color: "javascript:1", label: "<b>", cookie: C3 },
] }));
assert.equal(mixed.ok, true); assert.deepEqual(mixed.items.map((i) => i.info.userId), [7, 9]); assert.equal(mixed.skipped, 4);
assert.equal(mixed.items[1].info.avatar, ""); assert.match(mixed.items[1].color, /^#[0-9a-f]{6}$/);
assert.equal(A.parseImport("x".repeat(3_000_000)).ok, false);

console.log("accounts: ok");
