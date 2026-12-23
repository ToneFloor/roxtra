// One fresh login ticket per launch, asked the way Roblox's own launcher asks. It is never logged, stored or kept.
// Not through core/net: the answer is a header, the request carries a signature, and nothing about it may be cached or repeated.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 58242-58260 + 58440-58530 (client assertion, CSRF handshake), 20911-20935 + 21155-21420 (the bound token: v1|sha256(body)|time|sign(hash|time|url|METHOD)|sign(|time|url|METHOD)).
import { TICKET_URL, ticketFrom } from "./uri";

const ASSERTION_URL = "https://auth.roblox.com/v1/client-assertion/", ASSERTION_MS = 1500;
/** A click counts for 5 seconds: the link must open inside them. */
export const TICKET_BUDGET_MS = 3800;

const base64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Roblox ties a login to a key pair in its own database. null: this browser has none. */
async function readKey(): Promise<CryptoKey | null> {
  const meta = document.querySelector('meta[name="hardware-backed-authentication-data"]'), at = (k: string) => meta?.getAttribute(`data-hba-indexed-db-${k}`);
  const name = at("name"), store = at("obj-store-name"), key = at("key-name");
  if (!name || !store || !key) return null;
  const info = (await indexedDB.databases()).find((d) => d.name === name);
  if (!info) return null; // never create Roblox's database
  const open = indexedDB.open(name, info.version);
  open.onupgradeneeded = () => open.transaction?.abort();
  const db = await asked(open);
  try { const pair = await asked<unknown>(db.transaction(store, "readonly").objectStore(store).get(key)), k = (pair as CryptoKeyPair | undefined)?.privateKey; return k instanceof CryptoKey ? k : null; }
  finally { db.close(); }
}

/** The signature Roblox wants on this one request, or nothing without a key. */
export async function boundAuthHeader(url: string, method: string, body: string, key: CryptoKey | null, now = Date.now()): Promise<Record<string, string>> {
  if (!key) return {};
  const utf8 = new TextEncoder(), time = String(Math.floor(now / 1000)), rest = `|${time}|${url}|${method.toUpperCase()}`;
  const hash = base64(await crypto.subtle.digest("SHA-256", utf8.encode(body)));
  const sign = async (s: string) => base64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8.encode(s)));
  return { "x-bound-auth-token": ["v1", hash, time, ...await Promise.all([sign(hash + rest), sign(rest)])].join("|") };
}

/** null: signed out, refused, or not here before `until`. */
export async function fetchTicket(until = Date.now() + TICKET_BUDGET_MS): Promise<string | null> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), Math.max(0, until - Date.now()));
  try {
    const key = await Promise.race([readKey().catch(() => null), new Promise<null>((none) => { stop.signal.addEventListener("abort", () => none(null)); })]); // a database that never answers may not hold up every later join
    const ask = async (url: string, method: "GET" | "POST", body: string, extra: Record<string, string> = {}, signal: AbortSignal = stop.signal) =>
      fetch(url, { method, credentials: "include", cache: "no-store", signal, ...(method === "POST" ? { body } : {}), headers: { ...await boundAuthHeader(url, method, body, key), ...extra } });
    const assertion = await ask(ASSERTION_URL, "GET", "", {}, AbortSignal.any([stop.signal, AbortSignal.timeout(ASSERTION_MS)])).then(async (r) => r.ok ? (await r.json() as { clientAssertion?: unknown }).clientAssertion : null).catch(() => null);
    const body = typeof assertion === "string" ? JSON.stringify({ clientAssertion: assertion }) : "{}";
    const post = (token: string) => ask(TICKET_URL, "POST", body, { "Content-Type": "application/json", ...(token ? { "X-CSRF-TOKEN": token } : {}) });
    let r = await post(document.querySelector<HTMLElement>('meta[name="csrf-token"]')?.dataset["token"] ?? "");
    const fresh = r.status === 403 ? r.headers.get("x-csrf-token") : null;
    if (fresh) r = await post(fresh); // the handshake, once
    return r.ok ? ticketFrom(r.headers) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
