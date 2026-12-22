// The vault: stored format, encryption, import and export. Every login here is made up.
// Part 1 fails when a vault saved by 0.8.0 no longer opens. Part 2 is 0.8.0's own accounts.test.mjs, assertions unchanged. Part 3: what 0.8.0 got wrong.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { webcrypto } from "node:crypto";
import { load } from "../kit.mjs";

const V = await load("", { code: `export * from "./features/accounts/vault/format"; export * from "./features/accounts/vault/crypto"; export * from "./features/accounts/vault/transfer";` });
const old = JSON.parse(fs.readFileSync(new URL("./vault-0.8.0.json", import.meta.url), "utf8"));
const read = (s) => structuredClone(s);

// ── 1. saved by 0.8.0 ──
test("a vault saved by 0.8.0 opens with the same passphrase, field by field", async () => {
  const v = V.parseVault(read(old.stored));
  assert.equal(v.lock.iter, 600_000); assert.equal(v.kept.length, 0);
  assert.equal(await V.unlockKey(v.lock, "made-up passphrase 08"), null, "a passphrase that only looks the same stays out");
  const key = await V.unlockKey(v.lock, old.passphrase);
  assert.ok(key);
  for (const a of v.accounts) assert.equal((await V.loginOf(a, key)).reveal(), old.logins[a.userId]);
  assert.deepEqual(v.accounts.map(({ id: _i, enc: _e, ...a }) => a), [
    { userId: 101, name: "sample_one", displayName: "Sample Öne", avatar: "https://tr.rbxcdn.com/sample1/150/150/AvatarHeadshot/Png", label: "", color: "#e0634b", added: 1700000000000 },
    { userId: 102, name: "sample_two", displayName: "Sample Two", avatar: "", label: "Alt", color: "#123456", added: 1700000001000, unverified: true }]);
  assert.deepEqual(V.packVault(v), old.stored, "read and written back: nothing changed, so 0.8.0 can still read it");
});
/** Opens a vault from the written spec alone, without our code: PBKDF2-SHA256, AES-256-GCM, the id as context. */
async function openBySpec(stored, pass) {
  const te = new TextEncoder(), un = (s) => Buffer.from(s, "base64"), { subtle } = webcrypto;
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: un(stored.lock.salt), iterations: stored.lock.iter }, await subtle.importKey("raw", te.encode(pass), "PBKDF2", false, ["deriveBits"]), 256);
  const key = await subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
  const open = async (b, aad) => new TextDecoder().decode(await subtle.decrypt({ name: "AES-GCM", iv: un(b.iv), additionalData: te.encode(aad), tagLength: 128 }, key, un(b.ct)));
  return [await open(stored.lock.check, "lock"), ...await Promise.all(stored.accounts.map((a) => open(a.enc, a.id)))];
}
test("what we write opens by the written format, so an older version can read it too", async () => {
  assert.deepEqual(await openBySpec(old.stored, old.passphrase), ["roxtra-accounts-lock-v1", old.logins[101], old.logins[102]], "(control) the reader opens 0.8.0's own");
  const v = V.parseVault(read(old.stored)), key = await V.unlockKey(v.lock, old.passphrase), next = await V.makeLock("another made-up one");
  const { vault, stuck } = await V.relock(v, next.lock, next.key, key);
  assert.deepEqual(stuck, []);
  assert.deepEqual(await openBySpec(JSON.parse(JSON.stringify(V.packVault(vault))), "another made-up one"), ["roxtra-accounts-lock-v1", old.logins[101], old.logins[102]]);
});

// ── 2. 0.8.0's own tests ──
// The names 0.8.0 used, over the new functions. lockAccounts and openAccounts were loops over what is one call now.
const A = {
  ...V, safeAvatarUrl: V.cleanAvatar, PBKDF2_ITER: V.ITERATIONS, b64: V.toB64, unb64: V.fromB64, encryptText: V.seal, decryptText: V.unseal,
  normalizeStore: (s) => V.parseVault(s), redactAll: (s) => s.accounts.map(V.redact), upsert: (s, a) => { const r = V.putAccount(s, a); return { ...r, store: r.vault }; },
  removeAccount: V.dropAccount, moveAccount: (s, id, dir) => V.moveAccount(s, id, (i) => i + dir),
  lockAccounts: async (s, key, lock) => (await V.relock(s, lock, key, null)).vault,
  openAccounts: async (s, key) => new Map(await Promise.all(s.accounts.map(async (a) => [a.id, await V.loginOf(a, key)]))),
  parseImport: (t) => { const r = V.parseImport(t); return r.ok ? { ...r, items: r.items.map((i) => ({ ...i, info: i.profile })) } : r; },
};
const store0 = (accounts = []) => ({ accounts, kept: [] });
test("0.8.0's accounts.test.mjs", async () => {
  const ck = (tag) => "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + tag.repeat(60);
  const C1 = ck("A1b2"), C2 = ck("Z9y8"), C3 = ck("Q7w6");
  const info = (n) => ({ userId: n, name: "user" + n, displayName: "User " + n, avatar: "https://tr.rbxcdn.com/abc/150/150/AvatarHeadshot/Png" });

  // cookie validation
  assert.equal(A.checkCookie(C1).ok, true);
  assert.equal(A.checkCookie("  " + C1 + "  ").value, C1, "trims");
  assert.equal(A.checkCookie(".ROBLOSECURITY=" + C1 + "; Path=/; HttpOnly").value, C1, "accepts name=value and cuts the attributes");
  assert.equal(A.checkCookie('"' + C1 + '"').value, C1, "strips quotes");
  for (const bad of ["", "   ", null, undefined, 5, "short", "a b " + C1, C1 + "\n" + C1, "x".repeat(59), "x".repeat(5000), C1.replace("A1b2", "A1,\\"), "x y" + C1])
    assert.equal(A.checkCookie(bad).ok, false, "rejects " + String(bad).slice(0, 20));
  assert.notEqual(A.checkCookie("hello world").ok, true);

  // cleaners
  assert.equal(A.cleanLabel("  Main \n <b>acc</b>  "), "Main b acc /b", "no markup characters, whitespace collapsed");
  assert.equal(A.cleanLabel("x".repeat(100)).length, 24);
  assert.equal(A.cleanLabel(5), "");
  assert.equal(A.cleanColor("#AABBCC"), "#aabbcc");
  assert.notEqual(A.cleanColor("red"), "red");
  assert.match(A.cleanColor("url(x)", 2), /^#[0-9a-f]{6}$/);
  assert.equal(A.safeAvatarUrl("https://tr.rbxcdn.com/x/150/150/y"), "https://tr.rbxcdn.com/x/150/150/y");
  for (const u of ["http://tr.rbxcdn.com/x", "https://evil.com/x", "https://rbxcdn.com.evil.com/x", "javascript:alert(1)", "", null, "https://x.rbxcdn.com.attacker.io/a"]) assert.equal(A.safeAvatarUrl(u), "", String(u));

  // Secret + redaction: the cookie never reaches a log
  const s = new A.Secret(C1);
  assert.equal(s.reveal(), C1);
  for (const out of [JSON.stringify(s), String(s), `${s}`, JSON.stringify({ a: s }), s + ""]) assert.ok(!out.includes("WARNING") && !out.includes("A1b2"), "Secret leaked: " + out.slice(0, 40));
  const acct = A.makeAccount(info(11), { cookie: C1 }, 0);
  const red = A.redact(acct);
  assert.ok(!("cookie" in red) && !("enc" in red));
  assert.ok(!JSON.stringify(red).includes("A1b2") && !JSON.stringify(red).includes("WARNING"), "redact() output has no session");
  assert.equal(red.hasSession, true);
  assert.ok(JSON.stringify(acct).includes("A1b2"), "(control) the raw record does carry it, so redact is doing real work");
  assert.ok(!JSON.stringify(A.redactAll(store0([acct]))).includes("A1b2"));
  const dirty = { who: "x", cookie: C1, deep: { list: [C1, "ok"], enc: { iv: "aaa", ct: "bbb" }, note: "failed for " + C1 + " badly" }, err: new Error("boom " + C1), sec: s };
  const cleaned = JSON.stringify(A.scrub(dirty));
  assert.ok(!cleaned.includes("A1b2") && !cleaned.includes("WARNING") && !cleaned.includes("aaa"), "scrub left a secret: " + cleaned);
  assert.ok(cleaned.includes("who") && cleaned.includes("ok"), "scrub keeps harmless data");
  assert.ok(!String(A.scrub(new Error("bad " + C2))).includes("Z9y8"));
  assert.ok(JSON.stringify(A.scrub("a short normal sentence about 12345")).includes("sentence"));

  // store model
  const norm = A.normalizeStore({ v: 1, accounts: [
    { ...acct },
    { ...acct, id: "other00001", userId: 11 },
    { ...acct, id: "bad id!", userId: 12 },
    { ...acct, id: "nosession1", userId: 13, cookie: undefined },
    { ...acct, id: "badcookie1", userId: 14, cookie: "has space " + C1 },
    { ...acct, id: "negative01", userId: -3 },
    { ...acct, id: "okaccount2", userId: 15, cookie: C2, avatar: "https://evil.com/a.png", color: "javascript:1", label: "<img onerror=1>" },
    "junk", null,
  ] });
  assert.deepEqual(norm.accounts.map((a) => a.userId), [11, 15], "only well-formed, unique accounts survive");
  assert.equal(norm.accounts[1].avatar, "", "off-site avatar dropped");
  assert.match(norm.accounts[1].color, /^#[0-9a-f]{6}$/);
  assert.ok(!norm.accounts[1].label.includes("<"));
  assert.deepEqual(V.packVault(A.normalizeStore(undefined)), { v: 1, accounts: [] }); // 0.8.0 also said this for null, see part 3
  assert.equal(A.normalizeStore({ accounts: Array.from({ length: 40 }, (_, i) => ({ ...acct, id: "acc" + String(i).padStart(7, "0"), userId: 100 + i })) }).accounts.length, A.MAX_ACCOUNTS, "capped");

  // upsert
  let st = store0();
  let r = A.upsert(st, A.makeAccount(info(1), { cookie: C1 }, 0)); assert.equal(r.action, "added"); st = r.store;
  r = A.upsert(st, A.makeAccount(info(2), { cookie: C2 }, 1)); st = r.store;
  st = A.patchAccount(st, st.accounts[0].id, { label: "Main", color: "#112233" });
  r = A.upsert(st, { ...A.makeAccount({ ...info(1), displayName: "Renamed" }, { cookie: C3 }, 5) });
  assert.equal(r.action, "updated"); assert.equal(r.store.accounts.length, 2);
  assert.equal(r.store.accounts[0].cookie, C3, "session refreshed"); assert.equal(r.store.accounts[0].label, "Main"); assert.equal(r.store.accounts[0].color, "#112233");
  assert.equal(r.store.accounts[0].displayName, "Renamed"); assert.equal(r.store.accounts[0].userId, 1);
  st = r.store;
  let full = store0();
  for (let i = 0; i < A.MAX_ACCOUNTS; i++) full = A.upsert(full, A.makeAccount(info(500 + i), { cookie: C1 }, i)).store;
  assert.equal(A.upsert(full, A.makeAccount(info(999), { cookie: C1 }, 0)).ok, false, "13th account refused");

  const p = A.patchAccount(st, st.accounts[1].id, { label: "Alt", color: "nope" });
  assert.equal(p.accounts[1].label, "Alt"); assert.match(p.accounts[1].color, /^#[0-9a-f]{6}$/); assert.equal(p.accounts[0].label, "Main");

  const gone = A.removeAccount(st, st.accounts[0].id);
  assert.equal(gone.accounts.length, 1);
  assert.ok(!JSON.stringify(gone).includes("A1b2") && !JSON.stringify(gone).includes(C3), "removed account leaves no session behind");
  assert.equal(A.removeAccount(st, "nope").accounts.length, 2);

  // reorder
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
  assert.notDeepEqual(A.moveAccount(st, ids[0], 1).accounts.map((a) => a.id), ids);

  // passphrase rules
  assert.ok(A.passphraseProblem("short")); assert.ok(A.passphraseProblem("        ")); assert.ok(A.passphraseProblem(null));
  assert.equal(A.passphraseProblem("correct horse battery"), null);

  // WebCrypto lock
  assert.ok(A.PBKDF2_ITER >= 310_000, "iteration count must stay at or above the OWASP floor for PBKDF2-SHA256");
  const { lock, key } = await A.makeLock("correct horse battery", 2000);
  assert.equal(lock.iter, 2000); assert.ok(lock.salt && lock.check.ct);
  assert.equal(await A.unlockKey(lock, "correct horse battery"), key, "right passphrase gives the same key");
  assert.equal(await A.unlockKey(lock, "correct horse batterY"), null, "WRONG passphrase is rejected");
  assert.equal(await A.unlockKey(lock, ""), null);
  const blob = await A.encryptText(key, C1, "acc1");
  assert.ok(!JSON.stringify(blob).includes("A1b2") && !JSON.stringify(blob).includes("WARNING"), "ciphertext hides the cookie");
  assert.equal(await A.decryptText(key, blob, "acc1"), C1);
  const blob2 = await A.encryptText(key, C1, "acc1"); assert.notEqual(blob.iv, blob2.iv, "fresh IV every time"); assert.notEqual(blob.ct, blob2.ct);
  const wrong = await A.deriveKey("another passphrase", lock.salt, 2000);
  await assert.rejects(() => A.decryptText(wrong, blob, "acc1"), /wrong passphrase/, "wrong key");
  await assert.rejects(() => A.decryptText(key, blob, "acc2"), /wrong passphrase/, "blob bound to its account");
  const raw = A.unb64(blob.ct); raw[3] ^= 1;
  await assert.rejects(() => A.decryptText(key, { iv: blob.iv, ct: A.b64(raw) }, "acc1"), /wrong passphrase/, "tampered ciphertext");
  const plain = store0([A.makeAccount(info(1), { cookie: C1 }, 0), A.makeAccount(info(2), { cookie: C2 }, 1)]);
  const locked = await A.lockAccounts(plain, key, lock);
  assert.ok(locked.lock && locked.accounts.every((a) => a.enc && !a.cookie));
  assert.ok(!JSON.stringify(locked).includes("A1b2") && !JSON.stringify(locked).includes("Z9y8") && !JSON.stringify(locked).includes("WARNING"), "locked store holds no plain session");
  assert.deepEqual(A.normalizeStore(V.packVault(locked)).accounts.length, 2, "locked store passes normalizeStore");
  const opened = await A.openAccounts(locked, key);
  assert.equal(opened.get(plain.accounts[0].id).reveal(), C1); assert.equal(opened.get(plain.accounts[1].id).reveal(), C2);
  await assert.rejects(() => A.openAccounts(locked, wrong), /wrong passphrase/);
  // 0.8.0 tested unlockedStore() here, which turned the whole vault back into plain text. No code does that any more.

  // export / import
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
});

// ── 3. what 0.8.0 lost ──
test("a vault we can't trust is refused as a whole, never read as empty", () => {
  const cut = (f) => { const s = read(old.stored); f(s); return s; };
  for (const [why, raw] of [
    ["null", null], ["text", "x"], ["a list", []], ["a newer version", cut((s) => { s.v = 2; })], ["no list", cut((s) => { delete s.accounts; })], ["a list that is not one", cut((s) => { s.accounts = {}; })],
    ["a lock with too many rounds", cut((s) => { s.lock.iter = 6_000_000; })], ["a lock without salt", cut((s) => { delete s.lock.salt; })], ["a lock without check", cut((s) => { s.lock.check = null; })],
    ["a null lock", cut((s) => { s.lock = null; })], ["sealed logins without a lock", cut((s) => { delete s.lock; })],
  ]) assert.throws(() => V.parseVault(raw), V.Damaged, why);
});
test("records we can't read survive every change, and removing an account takes its hidden copies along", () => {
  const s = read(old.stored), odd = { ...s.accounts[1], id: "Has-Dash", userId: 103, future: { a: 1 } }, copy = { ...s.accounts[0], id: "copy000001" };
  s.accounts.splice(1, 0, odd, "junk", copy);
  const v = V.parseVault(s), id = v.accounts[1].id;
  assert.deepEqual(v.accounts.map((a) => a.userId), [101, 102]);
  for (const [why, x] of [["label", V.patchAccount(v, id, { label: "x" })], ["move", V.moveAccount(v, id, () => 0)], ["save", V.putAccount(v, V.makeAccount({ userId: 9, name: "n", displayName: "N" }, { enc: s.accounts[0].enc }, 2)).vault]])
    assert.deepEqual(V.packVault(x).accounts.filter((a) => [odd.id, copy.id].includes(a.id) || a === "junk"), [odd, "junk", copy], why);
  assert.deepEqual(V.packVault(V.dropAccount(v, v.accounts[0].id)).accounts.map((a) => a.id ?? a), [id, odd.id, "junk"], "both copies of account 101 are gone");
});
test("relock: hidden records come along, and one that won't open is named instead of lost", async () => {
  const { lock, key } = await V.makeLock("first made-up", 2000), next = await V.makeLock("second made-up", 2000);
  const a = { ...V.makeAccount({ userId: 1, name: "a", displayName: "Ann" }, {}, 0) }; a.enc = await V.seal(key, "login-a", a.id);
  const hidden = { id: "Odd-Id", userId: 2, enc: await V.seal(key, "login-h", "Odd-Id"), more: 1 }, plain = { id: "Old-Id", cookie: "login-p" };
  const good = await V.relock({ accounts: [a], kept: [hidden, plain, 7], lock }, next.lock, next.key, key);
  assert.deepEqual(good.stuck, []);
  assert.equal(await V.unseal(next.key, good.vault.kept[0].enc, "Odd-Id"), "login-h"); assert.equal(good.vault.kept[0].more, 1);
  assert.equal(await V.unseal(next.key, good.vault.kept[1].enc, "Old-Id"), "login-p"); assert.ok(!("cookie" in good.vault.kept[1]), "no plain login stays"); assert.equal(good.vault.kept[2], 7);
  const bad = { ...a, id: "badbad0001", userId: 3, displayName: "Bea", enc: await V.seal(next.key, "x", "other") };
  assert.deepEqual((await V.relock({ accounts: [a, bad], kept: [], lock }, next.lock, next.key, key)).stuck, ["Bea"]);
});
