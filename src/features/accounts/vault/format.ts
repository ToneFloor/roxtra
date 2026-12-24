// The vault as it is stored in chrome.storage.local["rx.accounts"]. The shape is frozen: people have logins in it.
// `cookie` and `enc` hold a Roblox login. Whoever has that value is that account: never log it, show it or send it anywhere.

export const MAX_ACCOUNTS = 12;
export type Sealed = { iv: string; ct: string };
export type Lock = { salt: string; iter: number; check: Sealed };
export type Account = {
  id: string; userId: number; name: string; displayName: string; avatar: string; label: string; color: string; added: number;
  /** From an import; no switch has confirmed it yet. */
  unverified?: true;
  /** Plain login from before passphrases were required. Read, never written. */
  cookie?: string;
  enc?: Sealed;
};
/** `kept`: records we can't read. They go back to storage exactly as they came. */
export type Vault = { accounts: Account[]; lock?: Lock; kept: unknown[] };
export type PublicAccount = Omit<Account, "cookie" | "enc"> & { hasSession: true };
export type Profile = { userId: number; name: string; displayName: string; avatar?: string };

export type Who = { userId: number; name: string; displayName: string };
/** What the user is told. `code` is for our own pages; `current` is who is signed in, when that matters. */
export class AcctError extends Error { constructor(readonly code: string, message: string, readonly current: Who | null = null) { super(message); } }
/** The vault as a whole can't be read, so nothing may be written over it. */
export class Damaged extends AcctError { constructor() { super("damaged", "Your saved accounts can't be read, so ROXTRA left them untouched."); } }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
/** Any length, also one that is no multiple of four: a refused lock makes the whole vault "damaged". */
const isB64 = (v: unknown): v is string => typeof v === "string" && v.length < 20_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
export const isSealed = (v: unknown): v is Sealed => isObj(v) && isB64(v.iv) && isB64(v.ct);
const clip = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\x00-\x1F\x7F]/g, "").trim().slice(0, n) : "");

/** The user's own word for an account. */
export const cleanLabel = (v: unknown): string => (typeof v === "string" ? v.replace(/[\s\x00-\x1F\x7F<>]+/g, " ").trim().slice(0, 24) : "");
const SWATCHES = ["#e0634b", "#e2a13c", "#5aa75a", "#3fa7a0", "#8a8f99", "#c46aa0", "#a8844f", "#6f9fd8"] as const;
/** It goes into a style: only #rrggbb ever comes out. `i`: the account's place in the list. */
export const cleanColor = (v: unknown, i = 0): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : SWATCHES[i % SWATCHES.length] ?? SWATCHES[0]);
/** Only https pictures from Roblox's own picture host. */
export function cleanAvatar(v: unknown): string {
  if (typeof v !== "string" || v.length > 300 || !URL.canParse(v)) return "";
  const u = new URL(v);
  return u.protocol === "https:" && /^[a-z0-9-]+\.rbxcdn\.com$/i.test(u.hostname) ? u.href : "";
}
const names = (p: { name?: unknown; displayName?: unknown }) => { const name = clip(p.name, 40); return { name, displayName: clip(p.displayName, 60) || name }; };
export const cleanProfile = (p: { userId: number; name?: unknown; displayName?: unknown; avatar?: unknown }) => ({ userId: p.userId, ...names(p), avatar: cleanAvatar(p.avatar) });

// ── the login itself ──
/** Printable ASCII without space, double quote, comma, semicolon and backslash (RFC 6265). */
const COOKIE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;
export type CookieCheck = { ok: true; value: string } | { ok: false; why: string };
/** The bare value, or `.ROBLOSECURITY=value`, with or without `; Path=...` after it. */
export function checkCookie(raw: unknown): CookieCheck {
  if (typeof raw !== "string") return { ok: false, why: "Nothing to check." };
  const s = raw.trim().replace(/^(?:cookie\s*:\s*)?\.?ROBLOSECURITY\s*=\s*/i, "").replace(/;[^]*$/, "").trim().replace(/^["']+|["']+$/g, "");
  if (!s) return { ok: false, why: "The box is empty." };
  if (/\s/.test(s)) return { ok: false, why: "A login cookie has no spaces or line breaks. Copy the value again." };
  if (!COOKIE.test(s)) return { ok: false, why: "That contains characters a Roblox login cookie never has." };
  if (s.length < 60) return { ok: false, why: "That is too short to be a Roblox login cookie." };
  if (s.length > 4096) return { ok: false, why: "That is too long to be a Roblox login cookie." };
  return { ok: true, value: s };
}
/** A login in memory. It prints as "[redacted]" everywhere; only reveal() gives the value. */
export class Secret {
  readonly #v: string;
  constructor(v: string) { this.#v = v; }
  reveal(): string { return this.#v; }
  toJSON(): string { return "[redacted]"; }
  toString(): string { return "[redacted]"; }
  [Symbol.toPrimitive](): string { return "[redacted]"; }
}
const SECRET_KEY = /^(cookie|enc|key|pass|passphrase|secret|value|ct|iv|salt|check)$/i;
/** A copy that is safe to show or log: anything that could be a login becomes "[redacted]". */
export function scrub(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return v.replace(/[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]{80,}/g, "[redacted]");
  if (v instanceof Secret) return "[redacted]";
  if (v instanceof Error) return scrub(v.message, depth + 1);
  if (!v || typeof v !== "object") return v;
  if (depth > 6) return "[deep]";
  if (Array.isArray(v)) return v.map((x) => scrub(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) ? "[redacted]" : scrub(x, depth + 1)]));
}
export function redact({ cookie: _c, enc: _e, ...rest }: Account): PublicAccount { return { ...rest, hasSession: true }; }

// ── read and write ──
function readLock(v: unknown): Lock {
  if (isObj(v) && isB64(v.salt) && Number.isInteger(v.iter) && Number(v.iter) >= 1000 && Number(v.iter) <= 5_000_000 && isSealed(v.check))
    return { salt: v.salt, iter: Number(v.iter), check: { iv: v.check.iv, ct: v.check.ct } };
  throw new Damaged();
}
function readAccount(a: unknown, i: number): Account | null {
  if (!isObj(a) || !posInt(a.userId) || typeof a.id !== "string" || !/^[a-z0-9]{6,32}$/.test(a.id)) return null;
  const plain = checkCookie(a.cookie), login = isSealed(a.enc) ? { enc: { iv: a.enc.iv, ct: a.enc.ct } } : plain.ok ? { cookie: plain.value } : null;
  return login && {
    id: a.id, ...cleanProfile({ ...a, userId: a.userId }), label: cleanLabel(a.label), color: cleanColor(a.color, i),
    added: typeof a.added === "number" && Number.isFinite(a.added) ? a.added : 0, ...(a.unverified === true ? { unverified: true } : {}), ...login,
  };
}
/** What is stored, checked. Throws Damaged when the whole can't be trusted: another version, no list, or logins without a readable lock.
 *  0.8.0 dropped such a lock, and the next passphrase then made every login unreadable for good. */
export function parseVault(raw: unknown): Vault {
  if (raw === undefined) return { accounts: [], kept: [] };
  if (!isObj(raw) || (raw.v !== undefined && raw.v !== 1) || !Array.isArray(raw.accounts)) throw new Damaged();
  const out: Vault = { accounts: [], kept: [], ...(raw.lock === undefined ? {} : { lock: readLock(raw.lock) }) };
  if (!out.lock && raw.accounts.some((a) => isObj(a) && a.enc !== undefined)) throw new Damaged();
  for (const x of raw.accounts as unknown[]) {
    const a = out.accounts.length < MAX_ACCOUNTS ? readAccount(x, out.accounts.length) : null;
    if (a && !out.accounts.some((b) => b.id === a.id || b.userId === a.userId)) out.accounts.push(a); else out.kept.push(x);
  }
  return out;
}
export const packVault = (v: Vault): object => ({ v: 1, accounts: [...v.accounts, ...v.kept], ...(v.lock ? { lock: v.lock } : {}) });

// ── changes: each gives a new vault ──
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
export function makeAccount(p: Profile, login: { enc?: Sealed; cookie?: string }, i: number, now = Date.now()): Account {
  return { id: newId(), ...cleanProfile(p), label: "", color: cleanColor(null, i), added: now, ...login };
}
export type Put = { ok: true; vault: Vault; action: "added" | "updated"; account: Account } | { ok: false; why: string };
/** The same Roblox user: new login and names, but the label, colour and place stay. */
export function putAccount(v: Vault, a: Account): Put {
  const old = v.accounts.find((x) => x.userId === a.userId);
  if (!old) return v.accounts.length >= MAX_ACCOUNTS ? { ok: false, why: `You can keep up to ${MAX_ACCOUNTS} accounts. Remove one first.` } : { ok: true, vault: { ...v, accounts: [...v.accounts, a] }, action: "added", account: a };
  const { cookie: _c, enc: _e, unverified: _u, ...keep } = old;
  const account: Account = { ...keep, name: a.name, displayName: a.displayName, avatar: a.avatar || old.avatar, ...(a.unverified ? { unverified: true } : {}), ...(a.enc ? { enc: a.enc } : a.cookie ? { cookie: a.cookie } : {}) };
  return { ok: true, vault: { ...v, accounts: v.accounts.map((x) => x === old ? account : x) }, action: "updated", account };
}
/** Gone with its login, also from records we could not read. */
export function dropAccount(v: Vault, id: string): Vault {
  const gone = v.accounts.find((a) => a.id === id);
  return !gone ? v : { ...v, accounts: v.accounts.filter((a) => a !== gone), kept: v.kept.filter((k) => !isObj(k) || (k.id !== id && k.userId !== gone.userId)) };
}
export const patchAccount = (v: Vault, id: string, p: { label?: unknown; color?: unknown }): Vault => ({ ...v, accounts: v.accounts.map((a, i) => a.id !== id ? a
  : { ...a, ...(p.label === undefined ? {} : { label: cleanLabel(p.label) }), ...(p.color === undefined ? {} : { color: cleanColor(p.color, i) }) }) });
/** Move one item to another index, clamped. A bad `from` changes nothing. */
export function reorder<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice();
  if (Number.isInteger(from) && from >= 0 && from < list.length) out.splice(Math.max(0, Math.min(list.length - 1, Math.trunc(to))), 0, ...out.splice(from, 1));
  return out;
}
export const moveAccount = (v: Vault, id: string, to: (now: number) => number): Vault => { const i = v.accounts.findIndex((a) => a.id === id); return i < 0 ? v : { ...v, accounts: reorder(v.accounts, i, to(i)) }; };
