// Local account switcher: PURE logic (no DOM, no chrome.*). The worker (background/accounts.ts) and the accounts page
// (options/accounts.ts) both import this; test/unit/accounts.test.mjs covers it.
//
// SENSITIVE DATA RULES (read before changing anything here):
//  - The only secret per account is the Roblox session cookie `.ROBLOSECURITY` (field `cookie`, or `enc` when a passphrase
//    is set). Whoever holds that value IS that Roblox account. It lives only in chrome.storage.local on this device.
//  - A decrypted cookie is held in a `Secret` (prints as "[redacted]" in JSON, String() and template strings).
//  - Anything shown in the UI or logged goes through `redact()` / `scrub()`; they never contain the cookie.
//  - Nothing here sends anything anywhere.

export const SAFETY_NOTE = "Saved only on this computer. Anyone with access to this browser profile can use these sessions. Never share an export.";
export const COOKIE_NAME = ".ROBLOSECURITY";
export const K_STORE = "rx.accounts";            // chrome.storage.local: the Store below (cookies inside = SENSITIVE)
export const K_KEY = "rx.accounts.key";          // chrome.storage.session: derived key while unlocked (memory only, cleared on browser close)
export const K_PENDING = "rx.accounts.pending";  // chrome.storage.session: encrypted preview awaiting confirmation
export const K_RESTORE = "rx.accounts.restore";  // chrome.storage.local: encrypted rollback backup during validation (older versions stored plaintext)

// Older browsers can only enumerate by reading everything, including K_RESTORE. Only names leave this function.
export async function storageKeys(area: { getKeys?: () => Promise<string[]>; get(keys: null): Promise<Record<string, unknown>> }): Promise<string[]> {
  return typeof area.getKeys === "function" ? area.getKeys() : Object.keys(await area.get(null));
}

export const MAX_ACCOUNTS = 12;
export const PBKDF2_ITER = 600_000;
export const MIN_PASSPHRASE = 8;
export const EXPORT_FORMAT = "roxtra-accounts";

export type Blob = { iv: string; ct: string };   // base64 AES-GCM iv + ciphertext (tag included)
export type Lock = { salt: string; iter: number; check: Blob };
export type Account = {
  id: string;                // local random id, not the Roblox id
  userId: number;
  name: string;              // username
  displayName: string;
  avatar: string;            // headshot URL (rbxcdn) or ""
  label: string;             // user-chosen name, may be ""
  color: string;             // #rrggbb
  added: number;
  unverified?: boolean;      // came from an import and was not checked against Roblox yet
  cookie?: string;           // SENSITIVE: the session, when no passphrase is set
  enc?: Blob;                // SENSITIVE: the session encrypted with the passphrase key
};
export type Store = { v: 1; accounts: Account[]; lock?: Lock };
export type PublicAccount = Omit<Account, "cookie" | "enc"> & { hasSession: true };

// ── small cleaners ───────────────────────────────────────────────────────────
export const cleanLabel = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 24) : "");
const clip = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
export const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const SWATCHES = ["#e0634b", "#e2a13c", "#5aa75a", "#3fa7a0", "#8a8f99", "#c46aa0", "#a8844f", "#6f9fd8"];
export const defaultColor = (i: number): string => SWATCHES[Math.abs(Math.trunc(i)) % SWATCHES.length];
export const cleanColor = (v: unknown, i = 0): string => (isColor(v) ? v.toLowerCase() : defaultColor(i));
/** Headshot URLs are kept only when they are https on rbxcdn.com (they are shown in an <img>). */
export function safeAvatarUrl(v: unknown): string {
  if (typeof v !== "string" || v.length > 300) return "";
  try { const u = new URL(v); return u.protocol === "https:" && /^[a-z0-9-]+\.rbxcdn\.com$/i.test(u.hostname) ? u.toString() : ""; } catch { return ""; }
}
const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
const isB64 = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 20000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
const isBlob = (v: unknown): v is Blob => !!v && typeof v === "object" && isB64((v as Blob).iv) && isB64((v as Blob).ct);

export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(b, (x) => (x % 36).toString(36)).join("") + Date.now().toString(36).slice(-3);
}

// ── the cookie value ─────────────────────────────────────────────────────────
// RFC 6265 cookie-octet: printable ASCII except space, double quote, comma, semicolon, backslash
const COOKIE_CHARS = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;
export type CookieCheck = { ok: true; value: string } | { ok: false; why: string };
/** Accepts the bare value, or `.ROBLOSECURITY=value` (optionally with `; Path=...` after it). Nothing else. */
export function checkCookie(raw: unknown): CookieCheck {
  if (typeof raw !== "string") return { ok: false, why: "Nothing to check." };
  let s = raw.trim();
  s = s.replace(/^(?:cookie\s*:\s*)?\.?ROBLOSECURITY\s*=\s*/i, "");
  const semi = s.indexOf(";");
  if (semi >= 0) s = s.slice(0, semi);
  s = s.trim().replace(/^["']+|["']+$/g, "");
  if (!s) return { ok: false, why: "The box is empty." };
  if (/\s/.test(s)) return { ok: false, why: "A login cookie has no spaces or line breaks. Copy the value again." };
  if (!COOKIE_CHARS.test(s)) return { ok: false, why: "That contains characters a Roblox login cookie never has." };
  if (s.length < 60) return { ok: false, why: "That is too short to be a Roblox login cookie." };
  if (s.length > 4096) return { ok: false, why: "That is too long to be a Roblox login cookie." };
  return { ok: true, value: s };
}

/** Holds a session cookie in memory. It prints as "[redacted]" everywhere; only reveal() returns the value. */
export class Secret {
  #v: string;
  constructor(v: string) { this.#v = v; }
  reveal(): string { return this.#v; }
  toJSON(): string { return "[redacted]"; }
  toString(): string { return "[redacted]"; }
  [Symbol.toPrimitive](): string { return "[redacted]"; }
}

// ── redaction ────────────────────────────────────────────────────────────────
const SECRET_KEYS = /^(cookie|enc|key|pass|passphrase|secret|value|ct|iv|salt|check)$/i;
const LONG_TOKEN = /[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]{80,}/g;
/** Deep copy that is safe to log: secret-ish keys and any 80+ char cookie-like token become "[redacted]". */
export function scrub(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return v.replace(LONG_TOKEN, "[redacted]");
  if (v instanceof Secret) return "[redacted]";
  if (v instanceof Error) return scrub(v.message, depth + 1);
  if (!v || typeof v !== "object") return v;
  if (depth > 6) return "[deep]";
  if (Array.isArray(v)) return v.map((x) => scrub(x, depth + 1));
  const o: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) o[k] = SECRET_KEYS.test(k) ? "[redacted]" : scrub(x, depth + 1);
  return o;
}
/** What the page and the logs may see of an account: everything except the session. */
export function redact(a: Account): PublicAccount {
  const { cookie: _c, enc: _e, ...rest } = a;
  return { ...rest, hasSession: true };
}
export const redactAll = (s: Store): PublicAccount[] => s.accounts.map(redact);

// ── store shape ──────────────────────────────────────────────────────────────
export const emptyStore = (): Store => ({ v: 1, accounts: [] });

/** Validates whatever is in storage. Drops malformed accounts, de-dupes, caps the count. Never throws. */
export function normalizeStore(raw: unknown): Store {
  const out = emptyStore();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as { accounts?: unknown; lock?: unknown };
  const L = r.lock as Lock | undefined;
  if (L && isB64(L.salt) && Number.isInteger(L.iter) && L.iter >= 1000 && L.iter <= 5_000_000 && isBlob(L.check)) out.lock = { salt: L.salt, iter: L.iter, check: { iv: L.check.iv, ct: L.check.ct } };
  const ids = new Set<string>(); const users = new Set<number>();
  for (const x of Array.isArray(r.accounts) ? r.accounts : []) {
    if (out.accounts.length >= MAX_ACCOUNTS) break;
    const a = x as Partial<Account> | null;
    if (!a || typeof a !== "object") continue;
    const userId = posInt(a.userId);
    if (!userId || typeof a.id !== "string" || !/^[a-z0-9]{6,32}$/.test(a.id) || ids.has(a.id) || users.has(userId)) continue;
    let cookie: string | undefined; let enc: Blob | undefined;
    if (isBlob(a.enc)) enc = { iv: a.enc.iv, ct: a.enc.ct };
    else { const c = checkCookie(a.cookie); if (c.ok) cookie = c.value; }
    if (!cookie && !enc) continue;
    ids.add(a.id); users.add(userId);
    out.accounts.push({
      id: a.id, userId, name: clip(a.name, 40), displayName: clip(a.displayName, 60) || clip(a.name, 40), avatar: safeAvatarUrl(a.avatar),
      label: cleanLabel(a.label), color: cleanColor(a.color, out.accounts.length), added: Number.isFinite(a.added) ? Number(a.added) : 0,
      ...(a.unverified === true ? { unverified: true } : {}), ...(cookie ? { cookie } : {}), ...(enc ? { enc } : {}),
    });
  }
  return out;
}

export type Info = { userId: number; name: string; displayName: string; avatar?: string };
/** Builds a new record from verified profile info. Exactly one of cookie / enc must be given. */
export function makeAccount(info: Info, secret: { cookie?: string; enc?: Blob }, index: number, now = Date.now()): Account {
  return {
    id: newId(), userId: info.userId, name: clip(info.name, 40), displayName: clip(info.displayName, 60) || clip(info.name, 40), avatar: safeAvatarUrl(info.avatar),
    label: "", color: defaultColor(index), added: now, ...(secret.cookie ? { cookie: secret.cookie } : {}), ...(secret.enc ? { enc: secret.enc } : {}),
  };
}

export type Upsert = { ok: true; store: Store; action: "added" | "updated"; account: Account } | { ok: false; why: string };
/** Same Roblox user id = refresh that record (new session + profile), keeping label, colour and position. */
export function upsert(store: Store, a: Account): Upsert {
  const i = store.accounts.findIndex((x) => x.userId === a.userId);
  if (i >= 0) {
    const old = store.accounts[i];
    const merged: Account = { ...old, name: a.name, displayName: a.displayName, avatar: a.avatar || old.avatar, cookie: a.cookie, enc: a.enc };
    if (!a.cookie) delete merged.cookie;
    if (!a.enc) delete merged.enc;
    if (!a.unverified) delete merged.unverified; else merged.unverified = true;
    const accounts = store.accounts.slice(); accounts[i] = merged;
    return { ok: true, store: { ...store, accounts }, action: "updated", account: merged };
  }
  if (store.accounts.length >= MAX_ACCOUNTS) return { ok: false, why: `You can keep up to ${MAX_ACCOUNTS} accounts. Remove one first.` };
  return { ok: true, store: { ...store, accounts: [...store.accounts, a] }, action: "added", account: a };
}

/** The record is dropped whole, session included. */
export const removeAccount = (store: Store, id: string): Store => ({ ...store, accounts: store.accounts.filter((a) => a.id !== id) });

export function patchAccount(store: Store, id: string, p: { label?: unknown; color?: unknown }): Store {
  return {
    ...store, accounts: store.accounts.map((a, i) => (a.id !== id ? a : {
      ...a, label: p.label === undefined ? a.label : cleanLabel(p.label), color: p.color === undefined ? a.color : cleanColor(p.color, i),
    })),
  };
}

/** Moves one item from index `from` to index `to` (clamped). Returns a new array. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || from < 0 || from >= list.length) return list.slice();
  const t = Math.max(0, Math.min(list.length - 1, Math.trunc(to)));
  const out = list.slice(); const [x] = out.splice(from, 1); out.splice(t, 0, x);
  return out;
}
export function moveAccount(store: Store, id: string, dir: -1 | 1): Store {
  const i = store.accounts.findIndex((a) => a.id === id);
  return i < 0 ? store : { ...store, accounts: reorder(store.accounts, i, i + dir) };
}

// ── passphrase lock (WebCrypto: PBKDF2-SHA256 -> AES-256-GCM) ────────────────
export function passphraseProblem(p: unknown): string | null {
  if (typeof p !== "string" || p.length < MIN_PASSPHRASE) return `Use at least ${MIN_PASSPHRASE} characters.`;
  if (p.length > 200) return "That is too long (200 characters at most).";
  if (!p.trim()) return "A passphrase of only spaces is not allowed.";
  return null;
}

const te = new TextEncoder(); const td = new TextDecoder();
export function b64(b: Uint8Array): string { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); }
export function unb64(s: string): Uint8Array { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; }
const bs = (b: Uint8Array) => b as unknown as BufferSource;

/** Passphrase -> 32 raw key bytes (base64). Slow on purpose. */
export async function deriveKey(pass: string, saltB64: string, iter: number): Promise<string> {
  const m = await crypto.subtle.importKey("raw", bs(te.encode(pass)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bs(unb64(saltB64)), iterations: iter }, m, 256);
  return b64(new Uint8Array(bits));
}
const aes = (keyB64: string, use: KeyUsage) => crypto.subtle.importKey("raw", bs(unb64(keyB64)), "AES-GCM", false, [use]);

/** `aad` binds the ciphertext to its purpose (an account id), so blobs cannot be swapped between accounts. */
export async function encryptText(keyB64: string, text: string, aad: string): Promise<Blob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: bs(iv), additionalData: bs(te.encode(aad)) }, await aes(keyB64, "encrypt"), bs(te.encode(text)));
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
/** Throws "wrong passphrase" for a wrong key, a changed ciphertext or a wrong aad (AES-GCM authenticates all three). */
export async function decryptText(keyB64: string, blob: Blob, aad: string): Promise<string> {
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bs(unb64(blob.iv)), additionalData: bs(te.encode(aad)) }, await aes(keyB64, "decrypt"), bs(unb64(blob.ct)));
    return td.decode(pt);
  } catch { throw new Error("wrong passphrase"); }
}

const CHECK_TEXT = "roxtra-accounts-lock-v1";
export async function makeLock(pass: string, iter = PBKDF2_ITER): Promise<{ lock: Lock; key: string }> {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(pass, salt, iter);
  return { lock: { salt, iter, check: await encryptText(key, CHECK_TEXT, "lock") }, key };
}
/** The derived key when `pass` is right, else null. */
export async function unlockKey(lock: Lock, pass: string): Promise<string | null> {
  const key = await deriveKey(pass, lock.salt, lock.iter);
  try { return (await decryptText(key, lock.check, "lock")) === CHECK_TEXT ? key : null; } catch { return null; }
}
/** Cookie -> enc for every account that still has a plain cookie. */
export async function lockAccounts(store: Store, key: string, lock: Lock): Promise<Store> {
  const accounts: Account[] = [];
  for (const a of store.accounts) {
    if (a.enc && !a.cookie) { accounts.push(a); continue; }
    const { cookie, ...rest } = a;
    accounts.push({ ...rest, enc: await encryptText(key, cookie ?? "", a.id) });
  }
  return { ...store, lock, accounts };
}
/** enc -> Secret per account id (throws "wrong passphrase" if the key is wrong). */
export async function openAccounts(store: Store, key: string): Promise<Map<string, Secret>> {
  const m = new Map<string, Secret>();
  for (const a of store.accounts) m.set(a.id, new Secret(a.enc ? await decryptText(key, a.enc, a.id) : (a.cookie ?? "")));
  return m;
}
/** Removes the passphrase: every account gets its plain cookie back. `secrets` comes from openAccounts. */
export function unlockedStore(store: Store, secrets: Map<string, Secret>): Store {
  const accounts = store.accounts.map((a) => { const { enc: _e, ...rest } = a; return { ...rest, cookie: secrets.get(a.id)?.reveal() ?? "" } as Account; });
  const { lock: _l, ...rest } = store;
  return { ...rest, accounts };
}

// ── export / import (the file holds sessions in PLAIN TEXT) ──────────────────
export type PlainEntry = { account: Account; cookie: string };
export function exportJson(entries: PlainEntry[], now = Date.now()): string {
  return JSON.stringify({
    format: EXPORT_FORMAT, version: 1, exportedAt: new Date(now).toISOString(),
    warning: "This file contains login sessions in plain text. Anyone with it can use these Roblox accounts. Keep it secret and delete it when done.",
    accounts: entries.map(({ account: a, cookie }) => ({ userId: a.userId, name: a.name, displayName: a.displayName, label: a.label, color: a.color, avatar: a.avatar, cookie })),
  }, null, 1);
}
export type Imported = { info: Info; cookie: string; label: string; color: string };
export function parseImport(text: unknown): { ok: true; items: Imported[]; skipped: number } | { ok: false; why: string } {
  if (typeof text !== "string" || text.length > 2_000_000) return { ok: false, why: "That file is not an accounts export." };
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, why: "That file is not valid JSON." }; }
  const d = j as { format?: unknown; accounts?: unknown } | null;
  if (!d || typeof d !== "object" || d.format !== EXPORT_FORMAT || !Array.isArray(d.accounts)) return { ok: false, why: "That file is not a Roxtra accounts export." };
  const items: Imported[] = []; let skipped = 0; const seen = new Set<number>();
  for (const x of d.accounts.slice(0, 200)) {
    const a = x as Record<string, unknown> | null;
    const userId = a ? posInt(a.userId) : null; const c = a ? checkCookie(a.cookie) : null;
    if (!a || !userId || !c || !c.ok || seen.has(userId) || items.length >= MAX_ACCOUNTS) { skipped++; continue; }
    seen.add(userId);
    items.push({ info: { userId, name: clip(a.name, 40), displayName: clip(a.displayName, 60) || clip(a.name, 40), avatar: safeAvatarUrl(a.avatar) }, cookie: c.value, label: cleanLabel(a.label), color: cleanColor(a.color, items.length) });
  }
  if (!items.length) return { ok: false, why: "No usable accounts were found in that file." };
  return { ok: true, items, skipped };
}
