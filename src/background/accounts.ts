// Local account switcher. Only accountSession accesses the browser cookie API.
// Everything stays on this computer: accounts live in chrome.storage.local, the unlock key in chrome.storage.session.
// The only network use is the user's own `users/authenticated` check (and the headshot lookup) against roblox.com.
//
// Safety rules enforced here:
//  - Every operation except opening the page is accepted ONLY from Roxtra's own pages (sender.url check); web pages and
//    content scripts cannot reach it. The Accounts page may do everything. The "Switch Accounts" window on roblox.com
//    (options/switcher.html in an iframe) may only do SWITCHER_OPS: no erase, export, import, remove or passphrase change.
//  - User actions require accounts.enabled. Startup recovery also runs while the switcher is off.
//  - Account lists are redacted. Export is explicit. Pending adds use session storage.
//  - During validation the original login is in a temporary local recovery marker, cleared after restore or successful switch.
import { loadSettings } from "../shared/settingsCore";
import {
  storageKeys, K_KEY, K_PENDING, K_RESTORE, K_STORE, MAX_ACCOUNTS, PBKDF2_ITER, Secret, checkCookie, decryptText, emptyStore, encryptText, exportJson, lockAccounts, makeAccount,
  makeLock, moveAccount, newId, normalizeStore, openAccounts, parseImport, passphraseProblem, patchAccount, redact, redactAll, removeAccount, safeAvatarUrl, scrub, unlockKey,
  unlockedStore, upsert, type Account, type Blob, type Info, type Store,
} from "../shared/accounts";
import { AcctError, WWW, beginSwap, changed, endSwap, getLive, recovering, removeLive, sessionDigest, setLive, type Cur, type Live } from "./accountSession";
import { forgetUserId } from "./rbx";

const WHO = "https://users.roblox.com/v1/users/authenticated";
const headshotUrl = (id: number) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`;
const PENDING_MS = 5 * 60_000;

// one operation at a time: a check temporarily swaps the live cookie, so two must never interleave
let tail: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => { const p = tail.then(fn, fn); tail = p.catch(() => undefined); return p; };
export { serial as serialAccountOp };

// ── storage ──────────────────────────────────────────────────────────────────
const readStore = async (): Promise<Store> => normalizeStore((await chrome.storage.local.get(K_STORE))[K_STORE]);
const writeStore = (s: Store) => chrome.storage.local.set({ [K_STORE]: s });

/** The AES key for sealing/opening sessions: "" when no passphrase is set, the session key when unlocked, else throws "locked". */
async function keyFor(store: Store): Promise<string> {
  if (!store.lock) return "";
  const k = (await chrome.storage.session.get(K_KEY))[K_KEY];
  if (typeof k === "string" && k) { try { await decryptText(k, store.lock.check, "lock"); return k; } catch { /* stale key */ } }
  throw new AcctError("locked", "Accounts are locked. Enter your passphrase to unlock them.");
}
async function secretOf(a: Account, key: string): Promise<Secret> {
  return new Secret(a.enc ? await decryptText(key, a.enc, a.id) : (a.cookie ?? ""));
}
/** No new session is ever saved in plain text: a passphrase comes first (setLock also encrypts any entries saved before this rule). */
const needPass = (store: Store) => { if (!store.lock) throw new AcctError("needpass", "Set a passphrase first (Passphrase lock, below). Saved logins are never stored without one."); };
/** Builds the stored record for a verified session, encrypted with the passphrase key. Same user id keeps the old local id. */
async function seal(store: Store, info: Info, cookie: string, key: string, extra: Partial<Account> = {}): Promise<Account> {
  needPass(store);
  const old = store.accounts.find((a) => a.userId === info.userId);
  const base = makeAccount(info, {}, store.accounts.length);
  const acct: Account = { ...base, id: old?.id ?? newId(), ...extra };
  acct.enc = await encryptText(key, cookie, acct.id);
  return acct;
}

// ── the live cookie ──────────────────────────────────────────────────────────
const lostSession = () => new AcctError("restore", "Recovery is unfinished. Open Manage accounts to retry or review the backup.");
type Backup = { had: boolean; target?: string; enc?: Blob; value?: string; manual?: boolean };
const readBackup = async (): Promise<Backup | undefined> => (await chrome.storage.local.get(K_RESTORE))[K_RESTORE] as Backup | undefined;
async function writeBackup(b: Backup) {
  await chrome.storage.local.set({ [K_RESTORE]: b });
  // An already open Accounts tab won't reload when the chooser focuses it.
  if (b.manual) void chrome.runtime.sendMessage?.({ type: "rx-acct-recovery" }).catch(() => undefined);
}
let prompt: { ticket: string; digest: string } | undefined;
let resetPrompt: typeof prompt;
async function resetDigest(store: Store) {
  const backup = await readBackup();
  if (!store.lock || backup === undefined) throw lostSession();
  return sessionDigest(JSON.stringify([store, backup]));
}
// Browser storage can reorder object keys between issuing and checking a ticket.
const snapshot = (b: Backup, live: Live | null) => sessionDigest(JSON.stringify([
  b?.had, b?.target, b?.manual, b?.value, b?.enc?.iv, b?.enc?.ct, live?.value,
]));

async function finishRecovery() {
  await chrome.storage.local.remove(K_RESTORE);
  prompt = resetPrompt = undefined;
  endSwap();
}

// shortcut: Cookie writes are not atomic. Use conditional writes if the browser adds them.
async function putBack(previous: string | undefined, live: Live | null) {
  await checkLive(live?.value);
  if (previous) await setLive(previous, live);
  else await removeLive(live?.value);
  await checkLive(previous);
}

async function previousValue(b: Backup, key: string) {
  if (b?.had !== true) return;
  if (b.enc) {
    try { return await decryptText(key, b.enc, "restore:" + (b.target ?? "")); }
    catch { return; } // Damaged backup: only explicit discard is safe.
  }
  const legacy = checkCookie(b.value);
  if (legacy.ok && legacy.value === b.value && !b.target) return b.value;
}

// Only an exact temporary write can be rolled back automatically. Never resume automatic
// rollback once a different login or sign-out has been observed, even across restarts.
async function recover(offer = false) {
  try {
    let b = await readBackup();
    if (b === undefined) { endSwap(); return; }
    let live = await getLive();
    const ours = !!live && !b?.manual && b?.target === await sessionDigest(live.value);
    const empty = b?.had === false && !b.enc && !b.value;
    if (empty && !ours && !b.manual) return finishRecovery();
    if (!ours && b?.target && !b.manual) {
      b = { ...b, manual: true };
      await writeBackup(b);
    }
    const key = empty ? "" : await keyFor(await readStore());
    const previous = await previousValue(b, key);
    if (previous && previous === live?.value) {
      await checkLive(previous);
      return finishRecovery();
    }
    if (ours && (previous || empty)) {
      try {
        await putBack(previous, live);
        return finishRecovery();
      } catch (e) {
        // A failed recovery is the last automatic attempt. Never loop on a refused write.
        if (empty && e instanceof AcctError && e.code === "changed") return finishRecovery();
        b = { ...b, manual: true };
        await writeBackup(b);
        live = await getLive();
      }
    }
    if (previous && !b.enc && key) {
      b = { had: true, enc: await encryptText(key, previous, "restore:") };
      await writeBackup(b);
    }
    if (offer) {
      prompt = { ticket: crypto.randomUUID(), digest: await snapshot(b, live) };
      return { ticket: prompt.ticket, canRestore: !!previous, signedIn: !!live };
    }
  } catch (e) {
    if (e instanceof AcctError && e.code === "locked") throw e;
    throw lostSession();
  }
}

async function resolveRecovery(m: { ticket?: unknown; action?: unknown }) {
  const key = await keyFor(await readStore());
  if (!prompt || prompt.ticket !== m.ticket || (m.action !== "restore" && m.action !== "discard")) throw changed();
  const { digest } = prompt;
  prompt = undefined;
  const b = await readBackup();
  const live = await getLive();
  if (b === undefined || await snapshot(b, live) !== digest) throw changed();
  if (m.action === "restore") {
    const previous = await previousValue(b, key);
    if (!previous) throw lostSession();
    try { await putBack(previous, live); } catch { throw lostSession(); }
  } else await checkLive(live?.value);
  await finishRecovery();
  await forgetUserId().catch(() => undefined);
  return {};
}

// ── Roblox calls (the only network use) ──────────────────────────────────────
/** An uncertain identity must block replacing the current login, not count as signed out. */
async function whoAmI(mode: "current" | "protect" | "switch" = "current"): Promise<Info | null> {
  const unknown = () => {
    if (mode === "protect") throw new AcctError("unsaved", "Roxtra could not tell which account is signed in, so nothing was changed.");
    if (mode === "switch") throw new AcctError("unverified", "Roblox couldn't verify this account. Try again later.");
    return null;
  };
  const res = await fetch(WHO, { credentials: "include", cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401) return null;
  if (res.status === 403) {
    if (mode === "switch") {
      const body = await res.json().catch(() => null);
      if (Array.isArray(body?.errors) && body.errors.some((e: unknown) =>
        e && typeof e === "object" && "message" in e && e.message === "User is moderated")) {
        throw new AcctError("moderated", "Roblox restricted this account. Sign in on Roblox to see the moderation notice.");
      }
    }
    return unknown();
  }
  if (res.status === 429) throw new AcctError("rate", "Roblox says too many requests. Wait a minute and try again.");
  if (!res.ok) throw new AcctError("net", `Roblox answered ${res.status}. Try again in a moment.`);
  const j = (await res.json()) as { id?: unknown; name?: unknown; displayName?: unknown };
  if (typeof j?.id !== "number" || !Number.isSafeInteger(j.id) || j.id <= 0 || typeof j.name !== "string") return unknown();
  return { userId: j.id, name: j.name, displayName: typeof j.displayName === "string" ? j.displayName : j.name };
}
async function headshot(id: number): Promise<string> {
  try {
    const res = await fetch(headshotUrl(id), { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return "";
    return safeAvatarUrl(((await res.json()) as { data?: { imageUrl?: string }[] })?.data?.[0]?.imageUrl);
  } catch { return ""; }
}
const withAvatar = async (i: Info): Promise<Info> => ({ ...i, avatar: await headshot(i.userId) });

/** Validate once. Only a switch to the expected account keeps the candidate session, or the newer login Roblox renewed it to. */
async function tryCookie(value: string, prev: Live | null, key: string, expect?: Account): Promise<Info | null> {
  if (prev && !key) throw new AcctError("needpass", "Set a passphrase first to protect your current login.");
  const target = await sessionDigest(value);
  const backup: Backup = prev
    ? { had: true, target, enc: await encryptText(key, prev.value, "restore:" + target) }
    : { had: false, target };
  await writeBackup(backup);
  beginSwap();
  let attempted = false, keep = false, conflict = false, candidate = value;
  try {
    await checkLive(prev?.value);
    attempted = true;
    await setLive(value, prev);
    await checkLive(value);
    const who = await whoAmI(expect === undefined ? "current" : "switch");
    if ((await getLive())?.value !== value) {
      // Roblox can answer with a renewed session cookie. Only a newer login of the expected account may stay.
      const now = expect && who?.userId === expect.userId ? await renewedFor(expect.userId) : null;
      if (!now) throw changed();
      candidate = now.value;
    }
    if (expect) {
      if (!who) throw new AcctError("expired", "Roblox no longer accepts that saved login (it expired, was signed out, or the account was banned). Your current session was not changed. Sign in to that account again.");
      if (who.userId !== expect.userId) throw new AcctError("mismatch", "That saved session belongs to a different Roblox account, so nothing was changed.");
      // A stale saved copy is recoverable. Keep rollback available until the live check and marker removal succeed.
      await afterSwitch(expect.id, key, candidate !== value ? candidate : undefined, who);
      if (expect.unverified || candidate !== value) await checkLive(candidate);
      await finishRecovery();
      keep = true;
    }
    return who;
  } catch (e) {
    conflict = e instanceof AcctError && e.code === "changed";
    throw e;
  } finally {
    try {
      if (attempted && !keep) {
        const live = await getLive();
        if (live?.value !== prev?.value) {
          if (conflict || live?.value !== candidate) throw changed();
          await putBack(prev?.value, live);
        }
      }
      if (!keep) await finishRecovery();
    } catch (e) {
      if (conflict || (e instanceof AcctError && e.code === "changed")) {
        if (prev) await writeBackup({ ...backup, manual: true });
        else await finishRecovery();
        throw changed();
      }
      throw lostSession();
    }
  }
}

/** The live login, when a fresh check says it belongs to `userId` and it stayed in place during that check. */
async function renewedFor(userId: number): Promise<Live | null> {
  const now = await getLive();
  if (!now) return null;
  const who = await whoAmI();
  return who?.userId === userId && (await getLive())?.value === now.value ? now : null;
}

/** After a switch: the account counts as verified, its username and display name become what Roblox just answered (an imported
 *  file could name it anything), and its saved copy follows a login Roblox renewed during the check.
 *  Without a passphrase nothing is re-saved (sessions are never stored in plain text). Never throws: the switch already happened,
 *  and leaving a renewed login later re-saves it (nothingToLose). Writes nothing when nothing changed. */
async function afterSwitch(id: string, key: string, renewed: string | undefined, who: Info) {
  try {
    const store = await readStore();
    const a = store.accounts.find((x) => x.id === id);
    const enc = renewed && store.lock ? await encryptText(key, renewed, id) : undefined;
    if (!a || a.userId !== who.userId) return;
    const names = makeAccount(who, {}, 0); // the same cleaning as a fresh save
    const renamed = a.name !== names.name || a.displayName !== names.displayName;
    if (!a.unverified && !enc && !renamed) return;
    const next: Account = { ...a, name: names.name, displayName: names.displayName, ...(enc ? { enc } : {}) };
    delete next.unverified;
    if (enc) delete next.cookie;
    await writeStore({ ...store, accounts: store.accounts.map((x) => (x.id === id ? next : x)) });
  } catch { /* stale copy: re-saved on the next switch away */ }
}
/** The saved login to switch to, read after nothingToLose may have re-saved a renewed copy of it. */
async function savedLogin(id: string, key: string) {
  const a = (await readStore()).accounts.find((x) => x.id === id);
  if (!a) throw new AcctError("missing", "That account is not saved any more.");
  return (await secretOf(a, key)).reveal();
}

// ── operations ───────────────────────────────────────────────────────────────

async function isUnlocked(store: Store) {
  try { await keyFor(store); return true; }
  catch (e) { if (e instanceof AcctError && e.code === "locked") return false; throw e; }
}
async function state(m: { check?: boolean }, sender: chrome.runtime.MessageSender) {
  const s = await loadSettings();
  const enabled = s["accounts.enabled"] === true;
  if (!enabled) return { enabled, accounts: [], locked: false, unlocked: true, signedIn: false, current: null as Cur, max: MAX_ACCOUNTS };
  const store = await readStore();
  const unlocked = await isUnlocked(store);
  let current: Cur = null; let signedIn = false;
  if (recovering && !unlocked) {
    if (!sender.frameId) resetPrompt = { ticket: crypto.randomUUID(), digest: await resetDigest(store) };
    return { enabled, accounts: [], locked: true, unlocked, signedIn, current, max: MAX_ACCOUNTS, pendingRecovery: true,
      resetTicket: sender.frameId ? undefined : resetPrompt?.ticket };
  }
  if (recovering) {
    const recovery = await recover(!sender.frameId);
    if (recovering) {
      if (!recovery) throw lostSession();
      return { enabled, accounts: [], locked: !!store.lock, unlocked, signedIn, current, max: MAX_ACCOUNTS, recovery };
    }
  }
  if (m.check !== false) {
    signedIn = !!(await getLive());
    if (signedIn) { const w = await whoAmI(); if (w) current = { userId: w.userId, name: w.name, displayName: w.displayName }; }
  }
  return { enabled, accounts: redactAll(store), locked: !!store.lock, unlocked, signedIn, current, max: MAX_ACCOUNTS, iter: PBKDF2_ITER };
}

/** "Save the account I'm signed in as now": the cookie comes from the browser, its owner from Roblox. */
async function saveCurrent(m: { from?: unknown }) {
  const store = await readStore(); needPass(store); const key = await keyFor(store);
  const live = await getLive();
  if (!live) throw new AcctError("signedout", "You are not signed in to Roblox in this browser.");
  const who = await whoAmI();
  if (!who) throw new AcctError("invalid", "Roblox did not accept the current session (signed out or expired).");
  if (m.from !== undefined && who.userId !== m.from) throw changed();
  return saveLogin(store, key, live, who);
}
async function saveLogin(store: Store, key: string, live: Live, who: Info, refreshAvatar = true) {
  await checkLive(live.value);
  const c = checkCookie(live.value);
  if (!c.ok) throw new AcctError("format", "The current session has an unexpected format, so it was not saved.");
  const acct = await seal(store, refreshAvatar ? await withAvatar(who) : who, c.value, key);
  const r = upsert(store, acct);
  if (!r.ok) throw new AcctError("full", r.why);
  await checkLive(live.value);
  await writeStore(r.store);
  return { action: r.action, account: redact(r.account) };
}

/** Add by cookie, step 1: check it (throwaway swap) and show whose it is. Nothing is saved until confirmAdd. */
async function preview(m: { cookie?: unknown }) {
  const store = await readStore(); needPass(store); const key = await keyFor(store);
  const c = checkCookie(m.cookie);
  if (!c.ok) throw new AcctError("format", c.why);
  const who = await tryCookie(c.value, await getLive(), key);
  if (!who) throw new AcctError("invalid", "Roblox couldn't verify this login. Sign in on Roblox to check the account.");
  const info = await withAvatar(who);
  const ticket = crypto.randomUUID();
  const enc = await encryptText(key, c.value, "preview:" + ticket);
  await chrome.storage.session.set({ [K_PENDING]: { ticket, enc, info, t: Date.now() } });
  const already = store.accounts.some((a) => a.userId === info.userId);
  return { ticket, info, already, full: !already && store.accounts.length >= MAX_ACCOUNTS };
}
// Two Accounts tabs may have different confirmation dialogs open.
async function takePreview(ticket: unknown) {
  const p = (await chrome.storage.session.get(K_PENDING))[K_PENDING] as { ticket: string; enc: Blob; info: Info; t: number } | undefined;
  if (!p || typeof ticket !== "string" || ticket !== p.ticket) return;
  await chrome.storage.session.remove(K_PENDING);
  if (Date.now() - p.t <= PENDING_MS) return p;
}
async function confirmAdd(m: { ticket?: unknown }) {
  const p = await takePreview(m.ticket);
  const expired = () => new AcctError("expired", "That check has expired. Paste the cookie and check it again.");
  if (!p) throw expired();
  const store = await readStore(); const key = await keyFor(store);
  const cookie = await decryptText(key, p.enc, "preview:" + p.ticket).catch(() => { throw expired(); });
  const r = upsert(store, await seal(store, p.info, cookie, key));
  if (!r.ok) throw new AcctError("full", r.why);
  await writeStore(r.store);
  return { action: r.action, account: redact(r.account) };
}
const cancelPending = async (m: { ticket?: unknown }) => { await takePreview(m.ticket); return {}; };

/** Throws unless replacing the live cookie loses nothing: signed out, or signed in as a saved account. Asked here and not by the
 *  page, because the page may have been open since before a sign-in in another tab. Returns the login that is safe to replace. */
async function nothingToLose(store: Store, key: string, live: Live | null, confirmed?: unknown): Promise<{live: Live | null; verified?: Info}> {
  if (!live) return { live };
  // Only an explicit confirmation of an unknown account permits leaving a still unidentified login.
  const who = await whoAmI(confirmed !== null ? "protect" : "current");
  if (who && who.userId !== confirmed) {
    const saved = store.accounts.find((x) => x.userId === who.userId);
    const same = (await getLive())?.value === live.value;
    if (saved && same && (await secretOf(saved, key)).reveal() === live.value) return { live, verified: who };
    // Roblox renewed a saved account's login (while browsing, or while answering just now): save the newer one, then leave it.
    const now = saved && !saved.unverified && store.lock ? await renewedFor(who.userId) : null;
    if (now) { await saveLogin(store, key, now, who, false); return { live: now, verified: who }; }
    if (!same) throw changed();
    throw new AcctError("unsaved", `You are signed in as ${who.displayName} (@${who.name}) and this login is not saved, so nothing was changed.`, who);
  }
  return { live };
}
async function checkLive(expected: string | undefined) {
  if ((await getLive())?.value !== expected) throw changed();
}

/** Switch = put that account's session in as the live cookie, then reload Roblox tabs. Restores the old session if it does not work.
 *  `force` comes only from the "Switch without saving" button. */
async function switchTo(m: { id?: unknown; force?: unknown; from?: unknown }) {
  const store = await readStore(); const key = await keyFor(store);
  const a = store.accounts.find((x) => x.id === m.id);
  if (!a) throw new AcctError("missing", "That account is not saved any more.");
  const { live } = await nothingToLose(store, key, await getLive(), m.force === true ? m.from : undefined);
  const secret = await savedLogin(a.id, key);
  const who = (await tryCookie(secret, live, key, a))!;
  await forgetUserId().catch(() => undefined); // playtime/notifications cached the old user id
  const tabs = await chrome.tabs.query({ url: WWW + "*" });
  for (const t of tabs) if (t.id != null) chrome.tabs.reload(t.id).catch(() => undefined);
  if (!tabs.length) await chrome.tabs.create({ url: WWW + "home" });
  return { reloaded: tabs.length, userId: who.userId, name: who.name, displayName: who.displayName };
}

/** "Add an account" in the Switch Accounts window: saves who is signed in, signs this browser out locally (Roblox is not told, so
 *  the saved session stays valid) and opens the sign-in page in that tab. If saving fails nothing is removed. */
async function addAnother(_m: unknown, sender: chrome.runtime.MessageSender) {
  const store = await readStore(); needPass(store); const key = await keyFor(store);
  const live = await getLive();
  const who = live && await whoAmI("protect");
  if (live && who) await saveLogin(store, key, live, who);
  await checkLive(live?.value);
  await removeLive(live?.value);
  await forgetUserId().catch(() => undefined); // signed out here: playtime/notifications must not keep the old account's id or hint
  await chrome.tabs.update(sender.tab!.id!, { url: WWW + "login" });
  return {};
}

// manage (labels and order are not secret, so these work while locked)
async function patch(m: { id?: unknown; label?: unknown; color?: unknown }) {
  const store = await readStore();
  if (typeof m.id !== "string") throw new AcctError("bad", "Bad request.");
  await writeStore(patchAccount(store, m.id, { label: m.label, color: m.color }));
  return { accounts: redactAll(await readStore()) };
}
async function move(m: { id?: unknown; dir?: unknown }) {
  const store = await readStore();
  if (typeof m.id !== "string" || (m.dir !== -1 && m.dir !== 1)) throw new AcctError("bad", "Bad request.");
  await writeStore(moveAccount(store, m.id, m.dir));
  return { accounts: redactAll(await readStore()) };
}
async function remove(m: { id?: unknown }) {
  const store = await readStore();
  if (typeof m.id !== "string") throw new AcctError("bad", "Bad request.");
  await writeStore(removeAccount(store, m.id)); // the record, with its session, is gone from storage
  return { accounts: redactAll(await readStore()) };
}

// passphrase lock
async function setLock(m: { pass?: unknown }) {
  const store = await readStore();
  if (store.lock) throw new AcctError("bad", "A passphrase is already set. Use change instead.");
  const why = passphraseProblem(m.pass); if (why) throw new AcctError("pass", why);
  const { lock, key } = await makeLock(m.pass as string);
  await writeStore(await lockAccounts(store, key, lock));
  await chrome.storage.session.set({ [K_KEY]: key });
  return {};
}
async function changeLock(m: { old?: unknown; pass?: unknown }) {
  const store = await readStore();
  if (!store.lock) throw new AcctError("bad", "No passphrase is set.");
  const k0 = typeof m.old === "string" ? await unlockKey(store.lock, m.old) : null;
  if (!k0) throw new AcctError("wrong", "Wrong passphrase.");
  const why = passphraseProblem(m.pass); if (why) throw new AcctError("pass", why);
  const plain = unlockedStore(store, await openAccounts(store, k0));
  const { lock, key } = await makeLock(m.pass as string);
  await writeStore(await lockAccounts(plain, key, lock));
  await chrome.storage.session.remove(K_PENDING);
  await chrome.storage.session.set({ [K_KEY]: key });
  return {};
}
async function unlock(m: { pass?: unknown }) {
  const store = await readStore();
  if (!store.lock) return {};
  const k = typeof m.pass === "string" ? await unlockKey(store.lock, m.pass) : null;
  if (!k) { await new Promise((r) => setTimeout(r, 500)); throw new AcctError("wrong", "Wrong passphrase."); }
  await chrome.storage.session.set({ [K_KEY]: k });
  resetPrompt = undefined;
  return {};
}
const lockNow = async () => { prompt = resetPrompt = undefined; await chrome.storage.session.remove([K_KEY, K_PENDING]); return {}; };
async function resetRecovery(m: { ticket?: unknown }) {
  if (!recovering || !resetPrompt || resetPrompt.ticket !== m.ticket) throw changed();
  const { digest } = resetPrompt;
  resetPrompt = undefined;
  const store = await readStore();
  if (await isUnlocked(store) || await resetDigest(store) !== digest) throw changed();
  // Drop temporary data first. Never delete the vault ahead of its recovery marker.
  await chrome.storage.session.remove([K_KEY, K_PENDING]);
  await chrome.storage.local.remove([K_RESTORE, K_STORE]);
  prompt = undefined;
  endSwap();
  return {};
}
/** For a forgotten passphrase (or a clean slate): erase every saved account and the lock. */
async function wipe() {
  if (recovering || await readBackup() !== undefined) throw lostSession();
  await chrome.storage.local.remove(K_STORE); await chrome.storage.session.remove([K_KEY, K_PENDING]);
  return {};
}

// backup (the file is plain text; the page makes the user confirm first)
async function exportAll() {
  const store = await readStore(); const key = await keyFor(store);
  if (!store.accounts.length) throw new AcctError("empty", "There are no saved accounts to export.");
  const secrets = await openAccounts(store, key);
  return { text: exportJson(store.accounts.map((a) => ({ account: a, cookie: secrets.get(a.id)!.reveal() }))), count: store.accounts.length };
}
async function importAll(m: { text?: unknown }) {
  const store = await readStore(); needPass(store); const key = await keyFor(store);
  const p = parseImport(m.text);
  if (!p.ok) throw new AcctError("file", p.why);
  let added = 0, duplicates = 0, skipped = p.skipped;
  for (const it of p.items) {
    // An import's identity is unchecked. Never overwrite a saved login with it.
    if (store.accounts.some(a => a.userId === it.info.userId)) { duplicates++; continue; }
    if (store.accounts.length >= MAX_ACCOUNTS) { skipped++; continue; }
    const acct = await seal(store, it.info, it.cookie, key, { label: it.label, color: it.color, unverified: true });
    store.accounts.push(acct);
    added++;
  }
  if (added) await writeStore(store);
  return { added, duplicates, skipped };
}

// Background-only exports for ROXTRA's MCP bridge. Never listed in OPS, so chrome.runtime.onMessage cannot reach them.
// Every one respects "switcher off" (accounts.enabled), like the Accounts page: list reports enabled:false and nothing
// else; recovery status still answers (startup recovery runs while the switcher is off).
type McpPick = { id?: string; userId?: number; name?: string };
const mcpOff = () => new AcctError("off", "The account switcher is turned off in Roxtra settings.");
const mcpNeedOn = async () => { if ((await loadSettings())["accounts.enabled"] !== true) throw mcpOff(); };
/** The saved account a switch would use: id first, then userId, then name or label (case-insensitive). The dry-run
 *  preview resolves through this too, so it always names the account the switch acts on. */
function mcpPick(store: Store, opts: McpPick | undefined) {
  const nameQ = typeof opts?.name === "string" ? opts.name.trim().toLowerCase() : "";
  return (typeof opts?.id === "string" ? store.accounts.find((x) => x.id === opts.id) : undefined) ??
    (typeof opts?.userId === "number" ? store.accounts.find((x) => x.userId === opts.userId) : undefined) ??
    (nameQ ? store.accounts.find((x) => x.name.toLowerCase() === nameQ || (x.label ?? "").toLowerCase() === nameQ) : undefined);
}
export const mcpAccounts = {
  // Already in the account queue. Reading IDs must never trigger recovery or a switch.
  savedUserIds: async () => {
    await mcpNeedOn();
    return (await readStore()).accounts.map(a => a.userId);
  },
  /** Dry-run preview only: which saved account a switch would pick. Reads metadata; never unlocks, recovers or switches. */
  resolve: async (opts: McpPick) => {
    await mcpNeedOn();
    const a = mcpPick(await readStore(), opts);
    return a ? { id: a.id, userId: a.userId, name: a.name, displayName: a.displayName, label: a.label, ...(a.unverified ? { unverified: true } : {}) } : null;
  },
  list: (opts?: { check?: boolean }) => serial(async () => {
    const s = await loadSettings();
    const enabled = s["accounts.enabled"] === true;
    if (!enabled) return { enabled, accounts: [], locked: false, unlocked: false, signedIn: false, current: null as Cur, pendingRecovery: recovering, max: MAX_ACCOUNTS };
    const store = await readStore();
    const unlocked = await isUnlocked(store);
    if (recovering && unlocked) { try { await recover(false); } catch { /* report pendingRecovery below */ } }
    let signedIn = false; let current: Cur = null; let checkError: string | undefined;
    if (opts?.check !== false && !recovering) {
      try {
        signedIn = !!(await getLive());
        if (signedIn) {
          const w = await whoAmI();
          if (w) current = { userId: w.userId, name: w.name, displayName: w.displayName };
        }
      } catch (e) {
        checkError = e instanceof AcctError ? e.message : "Check failed: " + String(scrub(e)).slice(0, 160);
      }
    }
    return {
      enabled, accounts: redactAll(store), locked: !!store.lock, unlocked, signedIn, current,
      pendingRecovery: recovering, max: MAX_ACCOUNTS, ...(checkError ? { checkError } : {}),
    };
  }),
  unlock: (passphrase: string) => serial(async () => {
    await mcpNeedOn();
    await unlock({ pass: passphrase });
    return { unlocked: true };
  }),
  switchTo: (opts: { id?: string; userId?: number; name?: string; force?: boolean; reloadTabs?: boolean }) => serial(async () => {
    await mcpNeedOn();
    if (recovering) { await recover(); if (recovering) throw lostSession(); }
    const store = await readStore(); const key = await keyFor(store);
    const a = mcpPick(store, opts);
    if (!a) throw new AcctError("missing", "That account is not saved any more.");
    const { live, verified } = opts?.force === true ? { live: await getLive(), verified: undefined }
      : await nothingToLose(store, key, await getLive());
    let who = verified;
    if (who?.userId !== a.userId || a.unverified) {
      const secret = await savedLogin(a.id, key);
      who = (await tryCookie(secret, live, key, a))!;
      await forgetUserId().catch(() => undefined);
    } else {
      // Reinstalling an older saved copy here would undo a renewal during the identity check.
      await checkLive(live?.value);
    }
    const result = { userId: who.userId, name: who.name, displayName: who.displayName, id: a.id, reloaded: 0 };
    if (opts?.reloadTabs === true) {
      try {
        const tabs = await chrome.tabs.query({ url: WWW + "*" });
        if (!tabs.length) await chrome.tabs.create({ url: WWW + "home" });
        const reloads = await Promise.allSettled(tabs.flatMap(t => t.id == null ? [] : [chrome.tabs.reload(t.id)]));
        result.reloaded = reloads.filter(r => r.status === "fulfilled").length;
        if (result.reloaded !== tabs.length) return { ...result, warning: "Some tabs did not reload." };
      } catch { return { ...result, warning: "Could not reload Roblox tabs." }; }
    }
    return result;
  }),
  saveCurrent: () => serial(() => mcpAccounts.saveCurrentQueued()),
  /** saveCurrent for an MCP op that already runs inside the account queue (serialAccountOp): queueing again would deadlock. */
  saveCurrentQueued: async () => {
    await mcpNeedOn();
    if (recovering) { await recover(); if (recovering) throw lostSession(); }
    return saveCurrent({});
  },
  exportAll: (opts?: { includeCookies?: boolean }) => serial(async () => {
    await mcpNeedOn();
    const store = await readStore(); const key = await keyFor(store);
    if (opts?.includeCookies === false) return { count: store.accounts.length, accounts: redactAll(store) };
    const secrets = await openAccounts(store, key);
    return {
      count: store.accounts.length,
      accounts: store.accounts.map((a) => ({
        id: a.id, userId: a.userId, name: a.name, displayName: a.displayName, label: a.label,
        ...(a.unverified ? { unverified: true } : {}), cookie: secrets.get(a.id)!.reveal(),
      })),
    };
  }),
  recovery: (action: "status" | "restore" | "discard") => serial(async () => {
    if (action === "status") {
      const store = await readStore();
      const backup = await readBackup();
      const unlocked = await isUnlocked(store);
      if (recovering && unlocked) {
        const rec = await recover(true);
        return { recovering, unlocked, canRestore: rec?.canRestore ?? false, signedIn: rec?.signedIn ?? !!(await getLive()) };
      }
      return { recovering, unlocked, hasBackup: backup !== undefined };
    }
    if (action !== "restore" && action !== "discard") throw new AcctError("bad", "Bad request.");
    await mcpNeedOn();
    if (!recovering) return { resolved: false, recovering: false };
    const rec = await recover(true);
    if (!recovering) return { resolved: true, action: "auto" };
    if (!rec?.ticket) throw lostSession();
    await resolveRecovery({ ticket: rec.ticket, action });
    return { resolved: true, action };
  }),
};

const OPS: Record<string, (m: any, sender: chrome.runtime.MessageSender) => Promise<object>> = {
  state, resolveRecovery, resetRecovery, saveCurrent, preview, confirmAdd, cancelPending, switch: switchTo, patch, move, remove, setLock, changeLock, unlock, lockNow, wipe, exportAll, importAll, addAnother,
};

// ── message plumbing ─────────────────────────────────────────────────────────
const PAGE_PATH = "/options/accounts.html";
const SWITCHER_PATH = "/options/switcher.html"; // the only account page roblox.com can frame (web_accessible_resources in build.mjs)
const SWITCHER_OPS = new Set(["state", "switch", "unlock", "saveCurrent", "addAnother"]);
/** Who may ask for `op`: the Accounts page as a whole tab, or the switcher window framed in a www.roblox.com tab. Nobody else. */
function allowed(sender: chrome.runtime.MessageSender, op: unknown): boolean {
  try {
    const u = new URL(sender.url ?? "");
    const own = new URL(chrome.runtime.getURL("/"));
    if (u.protocol !== own.protocol || u.host !== own.host) return false;
    const framed = (sender.frameId ?? 0) !== 0;
    if (u.pathname === PAGE_PATH) return !framed && op !== "addAnother";
    return u.pathname === SWITCHER_PATH && framed && SWITCHER_OPS.has(op as string) && !!sender.tab?.url?.startsWith(WWW);
  } catch { return false; }
}
/** The tab has the window open: set when the launcher (a content script) opened it after a real click, so a page script that
 *  frames the switcher by itself gets nothing. In storage.session, one key per tab: the worker may sleep while the window is open.
 *  The value is `{ token }`: a per-window secret the content script gave the frame it made (by postMessage, never through the
 *  page), which every framed request must carry. On top of that, `soleWindowFrame` refuses while the tab holds any other
 *  switcher.html frame. */
const WIN = "rx.accounts.window.";
const TOKEN_RE = /^[0-9a-f]{32}$/;
const SWITCHER_URL = () => chrome.runtime.getURL(SWITCHER_PATH);
/** Exactly one switcher.html document in the tab, and it is the sender. webNavigation does not list extension frames inside a web
 *  page, so the extension's own context list is read (runtime.getContexts, Chrome 116+). Without that API (Firefox) the
 *  per-window token alone decides. Vivaldi lists none: see the fallback inside. That the frame sits directly under the top page is
 *  checked by switcher.ts itself. */
async function soleWindowFrame(tabId: number, sender: chrome.runtime.MessageSender): Promise<boolean> {
  const rt = chrome.runtime as typeof chrome.runtime & { getContexts?: (f: object) => Promise<{ frameId: number; documentId?: string; documentUrl?: string }[]> };
  if (typeof rt.getContexts !== "function") return true;
  try {
    const base = SWITCHER_URL();
    const isSwitcher = (u = "") => u === base || u.startsWith(base + "?") || u.startsWith(base + "#");
    const ours = (await rt.getContexts({ contextTypes: ["TAB"], tabIds: [tabId] })).filter((c) => isSwitcher(c.documentUrl));
    if (!ours.length) {
      // Vivaldi (8.3) lists no documents inside tabs. The worker's client list does see them, but not their tab: so there it is one
      // switcher.html in the whole browser (the sender, a live switcher frame, must be that one; a window open in a 2nd tab is refused too).
      const cl = (globalThis as { clients?: { matchAll(o: object): Promise<{ url: string }[]> } }).clients;
      return !!cl && (await cl.matchAll({ includeUncontrolled: true, type: "window" })).filter((c) => isSwitcher(c.url)).length === 1;
    }
    return ours.length === 1 && ours[0].frameId === sender.frameId && ours[0].frameId > 0 && (!sender.documentId || ours[0].documentId === sender.documentId);
  } catch { return false; }
}
const winKey = (tabId: number) => WIN + tabId;
const forgetWindow = async (tabId: number) => { await chrome.storage.session.remove(winKey(tabId)); await syncWatch(); };
// A navigation of the tab or closing it ends the window (its flag goes). These two listeners are registered ONLY while some tab has the
// window open: registered always, they woke the worker on every www.roblox.com navigation and every closed tab, switcher on or off.
const onNav = (d: { tabId: number; frameId: number }) => { if (d.frameId === 0) void forgetWindow(d.tabId); };
const onGone = (id: number) => void forgetWindow(id);
let watching = false;
function watchWindows(on: boolean) {
  if (on === watching) return;
  watching = on;
  if (on) { chrome.webNavigation.onCommitted.addListener(onNav, { url: [{ hostEquals: "www.roblox.com" }] }); chrome.tabs.onRemoved.addListener(onGone); }
  else { chrome.webNavigation.onCommitted.removeListener(onNav); chrome.tabs.onRemoved.removeListener(onGone); }
}
const anyWindow = async (): Promise<boolean> => {
  const names = await storageKeys(chrome.storage.session);
  return names.some((k) => k.startsWith(WIN));
};
// one check at a time, in order, so an older "no window" answer can never land after a newer "open"
let watchQ: Promise<void> = Promise.resolve();
const syncWatch = (): Promise<void> => (watchQ = watchQ.then(async () => watchWindows(await anyWindow())).catch(() => undefined));
// shortcut: Firefox event pages may not wake for listeners added after startup (here, when a window opens), so a navigation while the
// page sleeps can leave the flag set until the window closes. Not fixed: the owner uses Vivaldi (Chromium), where this works.
// Registered synchronously at every worker start, so the navigation or tab close that woke the worker is delivered; dropped
// again right away when no window is open (removing a listener also stops the browser from waking the worker for it).
watchWindows(true);
void syncWatch();

async function openPage() {
  const s = await loadSettings();
  if (s["accounts.enabled"] !== true) return;
  const url = chrome.runtime.getURL("options/accounts.html");
  const [t] = await chrome.tabs.query({ url });
  if (t?.id != null) { await chrome.tabs.update(t.id, { active: true }); if (t.windowId != null) await chrome.windows.update(t.windowId, { focused: true }).catch(() => undefined); }
  else await chrome.tabs.create({ url });
}
const messageOf = (e: unknown): string => (e instanceof AcctError ? e.message : "Something went wrong: " + String(scrub(e)).slice(0, 160));

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (!msg || sender.id !== chrome.runtime.id) return;
  if (msg.type === "rx-acct-open") { void openPage(); return; } // "Manage accounts" in the Switch Accounts window: opens OUR page, nothing else
  if (msg.type === "rx-acct-window") {
    const tab = sender.tab?.id;
    if (tab == null || sender.frameId !== 0 || !sender.url?.startsWith(WWW)) return;
    if (msg.open === true && !(typeof msg.token === "string" && TOKEN_RE.test(msg.token))) return;
    (msg.open === true ? chrome.storage.session.set({ [winKey(tab)]: { token: msg.token } }).then(syncWatch) : forgetWindow(tab)).then(() => send({}), () => send({}));
    return true;
  }
  if (msg.type !== "rx-acct") return;
  if (!allowed(sender, msg.op)) { send({ ok: false, code: "sender", error: "Not allowed." }); return; }
  const op = typeof msg.op === "string" && Object.prototype.hasOwnProperty.call(OPS, msg.op) ? OPS[msg.op] : null;
  if (!op) { send({ ok: false, code: "bad", error: "Unknown request." }); return; }
  serial(async () => {
    if (sender.frameId) { // framed, so it is the window: allowed() lets no other frame through
      const k = winKey(sender.tab!.id!);
      const w = (await chrome.storage.session.get(k))[k] as { token?: unknown } | undefined;
      if (!w || typeof w.token !== "string" || !TOKEN_RE.test(w.token) || msg.token !== w.token) throw new AcctError("sender", "Not allowed.");
      if (!(await soleWindowFrame(sender.tab!.id!, sender))) throw new AcctError("sender", "Not allowed.");
    }
    if (msg.op !== "state" && (await loadSettings())["accounts.enabled"] !== true) throw new AcctError("off", "The account switcher is turned off in Roxtra settings.");
    if (recovering && !["state", "unlock", "lockNow", "cancelPending", "resolveRecovery", "resetRecovery", "wipe"].includes(msg.op)) {
      await recover();
      if (recovering) throw lostSession();
    }
    return op(msg, sender);
  }).then((r) => send({ ok: true, ...r }), (e) => send({ ok: false, code: e instanceof AcctError ? e.code : "error", error: messageOf(e), current: e instanceof AcctError ? e.current : null }));
  return true;
});

beginSwap(); // Block identity reads until the startup marker has been checked.
void serial(recover).catch(() => undefined); // retry before the next account operation
