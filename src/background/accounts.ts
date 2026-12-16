// Local account switcher: the ONLY place that reads or writes the Roblox session cookie (.ROBLOSECURITY).
// Everything stays on this computer: accounts live in chrome.storage.local, the unlock key in chrome.storage.session.
// The only network use is the user's own `users/authenticated` check (and the headshot lookup) against roblox.com.
//
// Safety rules enforced here:
//  - Every operation except opening the page is accepted ONLY from Roxtra's own pages (sender.url check); web pages and
//    content scripts cannot reach it. The Accounts page may do everything. The "Switch Accounts" window on roblox.com
//    (options/switcher.html in an iframe) may only do SWITCHER_OPS: no erase, export, import, remove or passphrase change.
//  - Nothing happens unless the `accounts.enabled` setting is on (default off).
//  - A session cookie is SENSITIVE: it is only held in a Secret, never put in a message back to the page, never logged.
//    The exceptions are exportAll (the user asked for the file) and the pending add-by-cookie (storage.session, 5 minutes).
//  - Checking a cookie swaps it into the browser for one request and ALWAYS puts the previous session back
//    (a crash-recovery marker restores it at the next worker start).
import { loadSettings } from "../shared/settingsCore";
import {
  COOKIE_NAME, K_KEY, K_PENDING, K_RESTORE, K_STORE, MAX_ACCOUNTS, PBKDF2_ITER, Secret, checkCookie, decryptText, emptyStore, encryptText, exportJson, lockAccounts, makeAccount,
  makeLock, moveAccount, newId, normalizeStore, openAccounts, parseImport, passphraseProblem, patchAccount, redact, redactAll, removeAccount, safeAvatarUrl, scrub, unlockKey,
  unlockedStore, upsert, type Account, type Info, type Store,
} from "../shared/accounts";
import { forgetUserId } from "./rbx";

const WWW = "https://www.roblox.com/";
const WHO = "https://users.roblox.com/v1/users/authenticated";
const headshotUrl = (id: number) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`;
const PENDING_MS = 5 * 60_000;

class AcctError extends Error { constructor(public code: string, message: string, public current: Cur = null) { super(message); } }

// one operation at a time: a check temporarily swaps the live cookie, so two must never interleave
let tail: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => { const p = tail.then(fn, fn); tail = p.catch(() => undefined); return p; };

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
type Live = chrome.cookies.Cookie;
function needCookies() { if (!chrome.cookies) throw new AcctError("perm", "The cookies permission is missing. Reload the extension."); }
const getLive = async (): Promise<Live | null> => { needCookies(); return (await chrome.cookies.get({ url: WWW, name: COOKIE_NAME })) ?? null; };
async function setLive(value: string, like?: Live | null): Promise<void> {
  needCookies();
  const c = await chrome.cookies.set({
    url: WWW, name: COOKIE_NAME, value, domain: like?.domain ?? ".roblox.com", path: like?.path ?? "/", secure: true, httpOnly: true,
    sameSite: like?.sameSite ?? "no_restriction", expirationDate: Date.now() / 1000 + 365 * 86400,
  });
  if (!c) throw new AcctError("cookie", "The browser refused to set the Roblox session.");
}
const removeLive = async () => { needCookies(); await chrome.cookies.remove({ url: WWW, name: COOKIE_NAME }); };
async function putBack(prev: Live | null): Promise<void> {
  try { if (prev) await setLive(prev.value, prev); else await removeLive(); await chrome.storage.local.remove(K_RESTORE); }
  catch { throw new AcctError("restore", "Could not put your previous Roblox session back. Open Roblox and sign in again, or switch to a saved account."); }
}
/** Worker start: if a check was cut short, put the previous session back. */
async function recover() {
  try {
    const m = (await chrome.storage.local.get(K_RESTORE))[K_RESTORE] as { had?: boolean; value?: string } | undefined;
    if (!m) return;
    if (m.had && typeof m.value === "string" && m.value) await setLive(m.value); else await removeLive();
    await chrome.storage.local.remove(K_RESTORE);
  } catch { /* try again next start */ }
}

// ── Roblox calls (the only network use) ──────────────────────────────────────
/** Who the live cookie belongs to; null = nobody. `sure`: an answer that does not settle it throws "unsaved" instead of null. */
async function whoAmI(sure = false): Promise<Info | null> {
  const unknown = () => { if (sure) throw new AcctError("unsaved", "Roxtra could not tell which account is signed in, so nothing was changed."); return null; };
  const res = await fetch(WHO, { credentials: "include", cache: "no-store", headers: { accept: "application/json" } });
  if (res.status === 401) return null;
  if (res.status === 403) return unknown(); // not proof of being signed out: a moderated account can get this too
  if (res.status === 429) throw new AcctError("rate", "Roblox says too many requests. Wait a minute and try again.");
  if (!res.ok) throw new AcctError("net", `Roblox answered ${res.status}. Try again in a moment.`);
  const j = (await res.json()) as { id?: unknown; name?: unknown; displayName?: unknown };
  if (typeof j?.id !== "number" || !Number.isSafeInteger(j.id) || j.id <= 0 || typeof j.name !== "string") return unknown();
  return { userId: j.id, name: j.name, displayName: typeof j.displayName === "string" ? j.displayName : j.name };
}
async function headshot(id: number): Promise<string> {
  try {
    const res = await fetch(headshotUrl(id), { credentials: "omit", cache: "no-store" });
    if (!res.ok) return "";
    return safeAvatarUrl(((await res.json()) as { data?: { imageUrl?: string }[] })?.data?.[0]?.imageUrl);
  } catch { return ""; }
}
const withAvatar = async (i: Info): Promise<Info> => ({ ...i, avatar: await headshot(i.userId) });

/** Puts `value` in as the live session for ONE `users/authenticated` call. keep=true leaves it in place when it is valid and (if
 *  `expect` is given) belongs to that user; every other outcome restores the previous session. Returns who it belongs to, or null. */
async function tryCookie(value: string, keep: boolean, expect?: number): Promise<Info | null> {
  const prev = await getLive();
  await chrome.storage.local.set({ [K_RESTORE]: { had: !!prev, value: prev?.value ?? "" } });
  let who: Info | null = null; let err: unknown;
  try { await setLive(value, prev); who = await whoAmI(); } catch (e) { err = e; }
  if (keep && who && (expect == null || who.userId === expect)) await chrome.storage.local.remove(K_RESTORE);
  else await putBack(prev);
  if (err) throw err;
  return who;
}

// ── operations ───────────────────────────────────────────────────────────────
type Cur = { userId: number; name: string; displayName: string } | null;

async function state(m: { check?: boolean }) {
  const s = await loadSettings();
  const enabled = s["accounts.enabled"] === true;
  if (!enabled) return { enabled, accounts: [], locked: false, unlocked: true, signedIn: false, current: null as Cur, max: MAX_ACCOUNTS };
  const store = await readStore();
  let unlocked = true;
  if (store.lock) { try { await keyFor(store); } catch { unlocked = false; } }
  let current: Cur = null; let signedIn = false;
  if (m.check !== false) {
    signedIn = !!(await getLive());
    if (signedIn) { const w = await whoAmI(); if (w) current = { userId: w.userId, name: w.name, displayName: w.displayName }; }
  }
  return { enabled, accounts: redactAll(store), locked: !!store.lock, unlocked, signedIn, current, max: MAX_ACCOUNTS, iter: PBKDF2_ITER };
}

/** "Save the account I'm signed in as now": the cookie comes from the browser, its owner from Roblox. */
async function saveCurrent() {
  const store = await readStore(); needPass(store); const key = await keyFor(store);
  const live = await getLive();
  if (!live) throw new AcctError("signedout", "You are not signed in to Roblox in this browser.");
  const who = await whoAmI();
  if (!who) throw new AcctError("invalid", "Roblox did not accept the current session (signed out or expired).");
  const c = checkCookie(live.value);
  if (!c.ok) throw new AcctError("format", "The current session has an unexpected format, so it was not saved.");
  const acct = await seal(store, await withAvatar(who), c.value, key);
  const r = upsert(store, acct);
  if (!r.ok) throw new AcctError("full", r.why);
  await writeStore(r.store);
  return { action: r.action, account: redact(r.account) };
}

/** Add by cookie, step 1: check it (throwaway swap) and show whose it is. Nothing is saved until confirmAdd. */
async function preview(m: { cookie?: unknown }) {
  const store = await readStore(); needPass(store); await keyFor(store);
  const c = checkCookie(m.cookie);
  if (!c.ok) throw new AcctError("format", c.why);
  const who = await tryCookie(c.value, false);
  if (!who) throw new AcctError("invalid", "Roblox did not accept that cookie. It may be expired, signed out, or not a real session.");
  const info = await withAvatar(who);
  await chrome.storage.session.set({ [K_PENDING]: { cookie: c.value, info, t: Date.now() } });
  return { info, already: store.accounts.some((a) => a.userId === info.userId), full: store.accounts.length >= MAX_ACCOUNTS && !store.accounts.some((a) => a.userId === info.userId) };
}
async function confirmAdd() {
  const p = (await chrome.storage.session.get(K_PENDING))[K_PENDING] as { cookie: string; info: Info; t: number } | undefined;
  await chrome.storage.session.remove(K_PENDING);
  if (!p || Date.now() - p.t > PENDING_MS) throw new AcctError("expired", "That check has expired. Paste the cookie and check it again.");
  const store = await readStore(); const key = await keyFor(store);
  const r = upsert(store, await seal(store, p.info, p.cookie, key));
  if (!r.ok) throw new AcctError("full", r.why);
  await writeStore(r.store);
  return { action: r.action, account: redact(r.account) };
}
const cancelPending = async () => { await chrome.storage.session.remove(K_PENDING); return {}; };

/** Throws unless replacing the live cookie loses nothing: signed out, or signed in as a saved account. Asked here and not by the
 *  page, because the page may have been open since before a sign-in in another tab. */
async function nothingToLose(store: Store): Promise<void> {
  const live = await getLive();
  if (!live) return;
  const who = await whoAmI(true); // offline or a Roblox error throws: nothing is changed
  if (who && !store.accounts.some((x) => x.userId === who.userId)) {
    throw new AcctError("unsaved", `You are signed in as ${who.displayName} (@${who.name}) and that account is not saved, so nothing was changed.`, { userId: who.userId, name: who.name, displayName: who.displayName });
  }
  if ((await getLive())?.value !== live.value) throw new AcctError("changed", "The signed-in account changed just now, so nothing was changed. Try again.");
}

/** Switch = put that account's session in as the live cookie, then reload Roblox tabs. Restores the old session if it does not work.
 *  `force` comes only from the "Switch without saving" button. */
async function switchTo(m: { id?: unknown; force?: unknown }) {
  const store = await readStore(); const key = await keyFor(store);
  const a = store.accounts.find((x) => x.id === m.id);
  if (!a) throw new AcctError("missing", "That account is not saved any more.");
  const secret = await secretOf(a, key);
  if (m.force !== true) await nothingToLose(store);
  const who = await tryCookie(secret.reveal(), true, a.userId);
  if (!who) throw new AcctError("expired", "That saved session is no longer valid (it expired, or you signed out of Roblox with it). Your current session was not changed. Sign in to that account normally, then save it again.");
  if (who.userId !== a.userId) throw new AcctError("mismatch", "That saved session belongs to a different Roblox account, so nothing was changed.");
  if (a.unverified) await writeStore({ ...store, accounts: store.accounts.map((x) => (x.id === a.id ? { ...x, unverified: undefined } : x)) });
  await forgetUserId().catch(() => undefined); // playtime/notifications cached the old user id
  const tabs = await chrome.tabs.query({ url: WWW + "*" });
  for (const t of tabs) if (t.id != null) chrome.tabs.reload(t.id).catch(() => undefined);
  if (!tabs.length) await chrome.tabs.create({ url: WWW + "home" });
  return { reloaded: tabs.length, userId: who.userId, name: who.name, displayName: who.displayName };
}

/** "Add an account" in the Switch Accounts window: saves who is signed in, signs this browser out locally (Roblox is not told, so
 *  the saved session stays valid) and opens the sign-in page in that tab. If saving fails nothing is removed. */
async function addAnother(_m: unknown, sender: chrome.runtime.MessageSender) {
  const store = await readStore(); needPass(store); await keyFor(store);
  if ((await getLive()) && (await whoAmI(true))) await saveCurrent();
  await removeLive();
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
  await chrome.storage.session.set({ [K_KEY]: key });
  return {};
}
async function unlock(m: { pass?: unknown }) {
  const store = await readStore();
  if (!store.lock) return {};
  const k = typeof m.pass === "string" ? await unlockKey(store.lock, m.pass) : null;
  if (!k) { await new Promise((r) => setTimeout(r, 500)); throw new AcctError("wrong", "Wrong passphrase."); }
  await chrome.storage.session.set({ [K_KEY]: k });
  return {};
}
const lockNow = async () => { await chrome.storage.session.remove(K_KEY); return {}; };
/** For a forgotten passphrase (or a clean slate): erase every saved account and the lock. */
async function wipe() {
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
  let store = await readStore(); const key = await keyFor(store);
  const p = parseImport(m.text);
  if (!p.ok) throw new AcctError("file", p.why);
  let added = 0, updated = 0, skipped = p.skipped;
  for (const it of p.items) {
    const acct = await seal(store, it.info, it.cookie, key, { label: it.label, color: it.color, unverified: true });
    const r = upsert(store, acct);
    if (!r.ok) { skipped++; continue; }
    store = r.store; if (r.action === "added") added++; else updated++;
  }
  await writeStore(store);
  return { added, updated, skipped, accounts: redactAll(store) };
}

const OPS: Record<string, (m: any, sender: chrome.runtime.MessageSender) => Promise<object>> = {
  state, saveCurrent, preview, confirmAdd, cancelPending, switch: switchTo, patch, move, remove, setLock, changeLock, unlock, lockNow, wipe, exportAll, importAll, addAnother,
};

// ── message plumbing ─────────────────────────────────────────────────────────
const PAGE_PATH = "/options/accounts.html";
const SWITCHER_PATH = "/options/switcher.html"; // the only account page roblox.com can frame (web_accessible_resources in build.mjs)
const SWITCHER_OPS = new Set(["state", "switch", "unlock", "saveCurrent", "addAnother"]);
/** Who may ask for `op`: the Accounts page as a whole tab, or the switcher window framed in a www.roblox.com tab. Nobody else. */
function allowed(sender: chrome.runtime.MessageSender, op: unknown): boolean {
  try {
    const u = new URL(sender.url ?? "");
    if (u.origin !== new URL(chrome.runtime.getURL("/")).origin) return false;
    const framed = (sender.frameId ?? 0) !== 0;
    if (u.pathname === PAGE_PATH) return !framed && op !== "addAnother";
    return u.pathname === SWITCHER_PATH && framed && SWITCHER_OPS.has(op as string) && !!sender.tab?.url?.startsWith(WWW);
  } catch { return false; }
}
/** The tab has the window open: set when the launcher (a content script) opened it after a real click, so a page script that
 *  frames the switcher by itself gets nothing. In storage.session, one key per tab: the worker may sleep while the window is open.
 *  shortcut: while the user has the window open, a hostile script on that page can still frame a second one; bind the frame too if that ever matters. */
const WIN = "rx.accounts.window.";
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
  const area = chrome.storage.session as typeof chrome.storage.session & { getKeys?: () => Promise<string[]> };
  const names = typeof area.getKeys === "function" ? await area.getKeys() : Object.keys(await area.get(null));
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
    (msg.open === true ? chrome.storage.session.set({ [winKey(tab)]: true }).then(syncWatch) : forgetWindow(tab)).then(() => send({}), () => send({}));
    return true;
  }
  if (msg.type !== "rx-acct") return;
  if (!allowed(sender, msg.op)) { send({ ok: false, code: "sender", error: "Not allowed." }); return; }
  const op = typeof msg.op === "string" && Object.prototype.hasOwnProperty.call(OPS, msg.op) ? OPS[msg.op] : null;
  if (!op) { send({ ok: false, code: "bad", error: "Unknown request." }); return; }
  serial(async () => {
    if (sender.frameId) { // framed, so it is the window: allowed() lets no other frame through
      const k = winKey(sender.tab!.id!);
      if ((await chrome.storage.session.get(k))[k] !== true) throw new AcctError("sender", "Not allowed.");
    }
    if (msg.op !== "state" && (await loadSettings())["accounts.enabled"] !== true) throw new AcctError("off", "The account switcher is turned off in Roxtra settings.");
    return op(msg, sender);
  }).then((r) => send({ ok: true, ...r }), (e) => send({ ok: false, code: e instanceof AcctError ? e.code : "error", error: messageOf(e), current: e instanceof AcctError ? e.current : null }));
  return true;
});

void serial(recover);
