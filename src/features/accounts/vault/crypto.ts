// Passphrase -> key -> sealed logins. The format is frozen: PBKDF2-SHA256, AES-256-GCM, plain base64. `context` ties a sealed value to its
// purpose (an account id), so nobody can move a login from one account to another.
import { type Account, isSealed, type Lock, type Sealed, Secret, type Vault } from "./format";

export const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 8;
const CHECK = "roxtra-accounts-lock-v1";
const bytes = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(s));
export const toB64 = (b: Uint8Array): string => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
export const fromB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function passphraseProblem(p: unknown): string | null {
  if (typeof p !== "string" || p.length < MIN_PASSPHRASE) return `Use at least ${MIN_PASSPHRASE} characters.`;
  if (p.length > 200) return "That is too long (200 characters at most).";
  return p.trim() ? null : "A passphrase of only spaces is not allowed.";
}

export async function deriveKey(pass: string, salt: string, iterations: number): Promise<string> {
  const from = await crypto.subtle.importKey("raw", bytes(pass), "PBKDF2", false, ["deriveBits"]);
  return toB64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(salt), iterations }, from, 256)));
}
const aes = (key: string, use: "encrypt" | "decrypt") => crypto.subtle.importKey("raw", fromB64(key), "AES-GCM", false, [use]);
export async function seal(key: string, text: string, context: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: toB64(iv), ct: toB64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bytes(context) }, await aes(key, "encrypt"), bytes(text)))) };
}
/** Throws for a wrong key, a changed value and a wrong context alike. */
export async function unseal(key: string, s: Sealed, context: string): Promise<string> {
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(s.iv), additionalData: bytes(context) }, await aes(key, "decrypt"), fromB64(s.ct))); }
  catch { throw new Error("wrong passphrase"); }
}
export async function makeLock(pass: string, iter = ITERATIONS): Promise<{ lock: Lock; key: string }> {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16))), key = await deriveKey(pass, salt, iter);
  return { lock: { salt, iter, check: await seal(key, CHECK, "lock") }, key };
}
export const keyFits = (lock: Lock, key: string): Promise<boolean> => unseal(key, lock.check, "lock").then((t) => t === CHECK, () => false);
/** The key when `pass` is right, else null. */
export async function unlockKey(lock: Lock, pass: string): Promise<string | null> {
  const key = await deriveKey(pass, lock.salt, lock.iter);
  return await keyFits(lock, key) ? key : null;
}
export const loginOf = async (a: Account, key: string): Promise<Secret> => new Secret(a.enc ? await unseal(key, a.enc, a.id) : a.cookie ?? "");

/** Every login under a new lock: plain ones are sealed, sealed ones (`old` is their key) are sealed again. Records we can't read come along when
 *  their login opens. Those that don't open are listed in `stuck`; then `vault` must not be saved, or they would be lost for good. */
export async function relock(v: Vault, lock: Lock, key: string, old: string | null): Promise<{ vault: Vault; stuck: string[] }> {
  const stuck: string[] = [];
  const again = async (enc: Sealed | undefined, plain: string | undefined, id: string, who: string): Promise<Sealed | undefined> => {
    if (!enc) return seal(key, plain ?? "", id);
    const text = old === null ? null : await unseal(old, enc, id).catch(() => null);
    if (text === null) { stuck.push(who); return undefined; }
    return seal(key, text, id);
  };
  const accounts: Account[] = [];
  for (const { cookie, ...a } of v.accounts) { const enc = await again(a.enc, cookie, a.id, a.displayName || a.name); accounts.push({ ...a, ...(enc ? { enc } : {}) }); }
  const kept: unknown[] = [];
  for (const k of v.kept) {
    if (!k || typeof k !== "object" || !("enc" in k || "cookie" in k)) { kept.push(k); continue; }
    const { cookie, ...rest } = k as { cookie?: unknown; enc?: unknown; id?: unknown };
    if (!isSealed(rest.enc) && typeof cookie !== "string") { kept.push(k); continue; } // no login in there
    const enc = await again(isSealed(rest.enc) ? rest.enc : undefined, typeof cookie === "string" ? cookie : undefined, String(rest.id), "an entry ROXTRA can't read");
    kept.push({ ...rest, ...(enc ? { enc } : {}) });
  }
  return { vault: { accounts, kept, lock }, stuck };
}
