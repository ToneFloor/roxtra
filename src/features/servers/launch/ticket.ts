// One fresh login ticket for one launch. The ticket, the client assertion and the key are a login: they go to the caller or into the request and nowhere
// else, no log, no storage, no error text. So not core/net, which may cache, repeat or report.
import { TICKET_URL, ticketFrom } from "./uri";

/** From the press. Chromium blocks a link to an app 5 s after it; the rest is for a busy computer. */
export const TICKET_BUDGET_MS = 4000;
const ASSERTION_MS = 1500, KEY_MS = 400; // both can be missing: they must leave time for the ticket
const ASSERTION_URL = "https://auth.roblox.com/v1/client-assertion/";

/** What `run` gives, or null when it fails, after `ms`, or when `outer` ends. Its signal ends with it in every case. */
function within<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T | null> {
  if (outer?.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const stop = new AbortController();
    const end = (v: T | null) => { clearTimeout(timer); outer?.removeEventListener("abort", none); resolve(v); stop.abort(); };
    const none = () => end(null), timer = setTimeout(none, ms);
    outer?.addEventListener("abort", none);
    run(stop.signal).then(end, none);
  });
}

/** What a database request ends with, null when it fails. */
const outcome = <T>(r: IDBRequest<T>) => new Promise<T | null>((go) => { r.onsuccess = r.onerror = () => go(r.error ? null : r.result); });

/** The key Roblox tied this login to, if it did. */
async function loginKey(signal: AbortSignal): Promise<CryptoKey | null> {
  const at = document.querySelector<HTMLElement>('meta[name="hardware-backed-authentication-data"]')?.dataset;
  const name = at?.["hbaIndexedDbName"], store = at?.["hbaIndexedDbObjStoreName"], entry = at?.["hbaIndexedDbKeyName"];
  if (!name || !store || !entry || !(await indexedDB.databases()).some((d) => d.name === name) || signal.aborted) return null; // opening a missing one would make it
  const opening = indexedDB.open(name);
  opening.onupgradeneeded = () => opening.transaction?.abort(); // deleted since we looked: don't make it
  const db = await outcome(opening);
  if (!db) return null;
  // nobody may be waiting any more, here or while it reads: an open one would block Roblox's own upgrade
  const close = () => db.close();
  signal.addEventListener("abort", close, { once: true });
  try {
    if (signal.aborted) return null;
    const pair: { privateKey?: CryptoKey } | null | undefined = await outcome(db.transaction(store).objectStore(store).get(entry));
    return pair?.privateKey ?? null;
  } finally { close(); }
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const base64 = (b: ArrayBuffer) => btoa(Array.from(new Uint8Array(b), (n) => String.fromCharCode(n)).join(""));
/** The signature for exactly this request. No key, or one that can't sign: no header, and Roblox decides. */
export async function boundAuthHeader(url: string, method: string, body: string, key: CryptoKey | null, now = Date.now()): Promise<Record<string, string>> {
  if (!key) return {};
  try {
    const hash = base64(await crypto.subtle.digest("SHA-256", utf8(body))), time = Math.floor(now / 1000), rest = `|${time}|${url}|${method.toUpperCase()}`;
    const proofs = await Promise.all([hash + rest, rest].map((s) => crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(s))));
    return { "x-bound-auth-token": ["v1", hash, time, ...proofs.map(base64)].join("|") };
  } catch { return {}; }
}

const signed = async (url: string, method: string, key: CryptoKey | null, signal: AbortSignal, body?: string, headers?: Record<string, string>): Promise<Response> =>
  fetch(url, { method, credentials: "include", cache: "no-store", signal, headers: { ...headers, ...await boundAuthHeader(url, method, body ?? "", key) }, ...(body !== undefined && { body }) });

/** What the ticket request says: the client assertion, or nothing when Roblox gives none. */
async function proof(key: CryptoKey | null, signal: AbortSignal): Promise<{ clientAssertion?: string }> {
  const r = await signed(ASSERTION_URL, "GET", key, signal);
  const { clientAssertion } = Object(r.ok && await r.json()) as Record<string, unknown>;
  return clientAssertion && typeof clientAssertion === "string" ? { clientAssertion } : {};
}

async function ask(signal: AbortSignal, unsigned: boolean): Promise<string | null> {
  const key = await within(KEY_MS, loginKey, signal);
  if (!key && !unsigned) return null;
  const body = JSON.stringify(await within(ASSERTION_MS, (s) => proof(key, s), signal) ?? {});
  const send = async (csrf: string | undefined, again: boolean): Promise<string | null> => {
    const r = await signed(TICKET_URL, "POST", key, signal, body, { "Content-Type": "application/json", ...(csrf && { "X-CSRF-TOKEN": csrf }) });
    if (r.ok) return ticketFrom(r.headers);
    const fresh = again && r.status === 403 && r.headers.get("x-csrf-token");
    return fresh ? send(fresh, false) : null; // once: a second 403 is a no
  };
  return send(document.querySelector<HTMLElement>('meta[name="csrf-token"]')?.dataset["token"], true);
}

/** null for every failure, and at `until` (like Date.now()) at the latest. Never rejects. unsigned false: without the login's key nothing is asked. */
export async function fetchTicket(until = Date.now() + TICKET_BUDGET_MS, unsigned = true): Promise<string | null> {
  const left = until - Date.now();
  return left > 0 ? within(left, (s) => ask(s, unsigned)) : null;
}
