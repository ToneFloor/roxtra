// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 57582-57658 (roblox-player URI: N3e placelauncherurl query, G3e/VU URI parts), 57738-57790 (ist/ost: #PlaceLauncherStatusPanel locale/channel data, RBXEventTrackerV2 browserid), 58242-58260 + 58440-58530 (E6/lL/dL: client assertion body capped at 2 s, POST auth.roblox.com/v1/authentication-ticket with credentials + X-CSRF-TOKEN handshake, rbx-authentication-ticket header), 58536-58553 (cL: hidden anchor click), 58648-58666 (M6: launch info), 20911-20935 + 21155-21420 (Roblox's bundled HBA client: x-bound-auth-token = v1|sha256(body)|ts|sign(hash|ts|url|METHOD)|sign(|ts|url|METHOD), key pair from the page's IndexedDB named by meta[name=hardware-backed-authentication-data]).
// ROXTRA's game launcher: the way Roblox's own Play button starts the player. Lazy module content/roblox-launch.js, imported by
// shared/launch.ts joinGame() from a click. One fresh authentication ticket per launch, a roblox-player: URI built from it, opened by a
// hidden top-level <a> click. If no ticket comes back (signed out, refused, too slow) the old roblox://experiences/start deep link opens.
// The ticket is a login credential: it only ever goes into the one URI handed to the OS, and is never logged, stored or cached.
// Not ported: RoGold's joinAttemptOrigin "RoGold" (ROXTRA sends "Roxtra"), its presenter/claim layer, matchmaking client-status ping,
// mobile/app links, telemetry, backend.
import { fallbackUrl, openUri, type JoinTarget } from "./launch";
import { csrfLoad, metaUid } from "./rcache";

export type { JoinTarget };
export type LaunchInfo = {
  ticket: string; launchTime: number; browserTrackerId: string; joinAttemptId: string;
  robloxLocale?: string | null; gameLocale?: string | null; channel?: string | null; launchExperience?: string | null;
};
export type LaunchResult = "player" | "fallback" | "none";

const PLACE_LAUNCHER = "https://www.roblox.com/Game/PlaceLauncher.ashx";
export const TICKET_URL = "https://auth.roblox.com/v1/authentication-ticket";
const ASSERTION_URL = "https://auth.roblox.com/v1/client-assertion/";
export const TICKET_HEADER = "rbx-authentication-ticket";
const LOCALE = "en_us";
const ORIGIN = "Roxtra";
/** Chromium keeps a click's transient user activation for 5 s; the URI must open inside it. */
export const TICKET_BUDGET_MS = 3800;
const ASSERTION_MS = 1500;
const REQUEST = { public: "RequestGame", server: "RequestGameJob", private: "RequestPrivateGame", follow: "RequestFollowUser" } as const;

const part = (k: string, v: string | number) => `${k}:${encodeURIComponent(String(v))}`;

/** The PlaceLauncher.ashx address the player calls back to join (the `placelauncherurl` part). */
export function placeLauncherUrl(t: JoinTarget, i: Pick<LaunchInfo, "browserTrackerId" | "joinAttemptId">): string {
  const q = new URLSearchParams();
  q.set("request", REQUEST[t.kind]);
  q.set("browserTrackerId", i.browserTrackerId);
  switch (t.kind) {
    case "public": q.set("placeId", String(t.placeId)); q.set("isPlayTogetherGame", "false"); break;
    case "server": q.set("placeId", String(t.placeId)); q.set("gameId", t.jobId); q.set("isPlayTogetherGame", "false"); break;
    case "private":
      q.set("placeId", String(t.placeId));
      if (t.accessCode) q.set("accessCode", t.accessCode);
      if (t.linkCode) q.set("linkCode", t.linkCode);
      break;
    case "follow": q.set("userId", String(t.userId)); break;
  }
  q.set("joinAttemptId", i.joinAttemptId);
  q.set("joinAttemptOrigin", ORIGIN);
  return `${PLACE_LAUNCHER}?${q}`;
}

/** roblox-player:1+launchmode:play+gameinfo:<ticket>+launchtime:<ms>+placelauncherurl:<encoded>+browsertrackerid:…+robloxLocale:…+gameLocale:…[+channel:…][+LaunchExp:…] */
export function playerUri(t: JoinTarget, i: LaunchInfo): string {
  const p = ["1", "launchmode:play", part("gameinfo", i.ticket), part("launchtime", i.launchTime), part("placelauncherurl", placeLauncherUrl(t, i)),
    part("browsertrackerid", i.browserTrackerId), part("robloxLocale", i.robloxLocale || LOCALE), part("gameLocale", i.gameLocale || LOCALE)];
  if (i.channel) p.push(part("channel", i.channel));
  if (i.launchExperience) p.push(part("LaunchExp", i.launchExperience));
  return `roblox-player:${p.join("+")}`;
}

/** The ticket from the response headers; null when missing or not a plausible ticket. */
export function ticketFrom(h: { get(name: string): string | null } | null | undefined): string | null {
  const v = h?.get(TICKET_HEADER)?.trim() ?? "";
  return v && /^[\x21-\x7e]{16,4096}$/.test(v) ? v : null;
}

/** A target the launcher can use: positive integer ids, a non-empty server / code. Anything else launches nothing. */
export function validTarget(t: unknown): t is JoinTarget {
  const o = t as Partial<Record<string, unknown>> | null;
  const id = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
  const str = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
  if (!o || typeof o !== "object") return false;
  switch (o.kind) {
    case "public": return id(o.placeId);
    case "server": return id(o.placeId) && str(o.jobId);
    case "private": return id(o.placeId) && (str(o.accessCode) || str(o.linkCode));
    case "follow": return id(o.userId);
    default: return false;
  }
}

// ── what the page knows (Roblox's own launcher reads the same) ──
/** browserid from Roblox's RBXEventTrackerV2 cookie, else a random 11-digit id like Roblox's own fallback. */
const pageCookie = () => { try { return globalThis.document?.cookie ?? ""; } catch { return ""; } }; // a sandboxed/opaque document throws
export function browserTrackerId(cookie = pageCookie()): string {
  for (const c of cookie.split(";")) {
    const at = c.indexOf("=");
    if (at < 0 || c.slice(0, at).trim() !== "RBXEventTrackerV2") continue;
    const id = new URLSearchParams(c.slice(at + 1).trim()).get("browserid");
    if (id && /^\d+$/.test(id)) return id;
  }
  return String(Math.floor(Math.random() * 9e10) + 1e10);
}
function pageLaunchData(): Pick<LaunchInfo, "robloxLocale" | "gameLocale" | "channel" | "launchExperience"> {
  const d = (document.querySelector("#PlaceLauncherStatusPanel") as HTMLElement | null)?.dataset;
  if (!d) return {};
  const v = (s: string | undefined) => (s ? s : null), yes = (s: string | undefined) => s === "true";
  const desktop = /Windows|Macintosh|Mac OS X/i.test(navigator.userAgent);
  return {
    robloxLocale: v(d.protocolRobloxLocale), gameLocale: v(d.protocolGameLocale),
    channel: yes(d.isOmitPlayerChannelForWinAndMacEnabled) && desktop ? null : v(d.protocolPlayerChannelName),
    launchExperience: yes(d.isDuarAutoOptInEnabled) ? (yes(d.isDuarOptOutDisabled) ? "InApp" : "PreferInApp") : null,
  };
}
const csrf = () => (document.querySelector('meta[name="csrf-token"]') as HTMLElement | null)?.dataset.token || (() => { const u = metaUid(); return u ? csrfLoad(u) : ""; })();

// ── hardware-backed auth (Roblox binds the session to a key pair in this origin's IndexedDB; requests it protects carry a signed token) ──
const b64 = (buf: ArrayBuffer) => { let s = ""; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s); };
const ECDSA = { name: "ECDSA", hash: { name: "SHA-256" } };
let keyP: Promise<CryptoKey | null> | null = null;
function hbaKey(): Promise<CryptoKey | null> {
  return keyP ??= (async () => {
    const m = document.querySelector('meta[name="hardware-backed-authentication-data"]');
    const db = m?.getAttribute("data-hba-indexed-db-name"), store = m?.getAttribute("data-hba-indexed-db-obj-store-name"), key = m?.getAttribute("data-hba-indexed-db-key-name");
    if (!db || !store || !key || !globalThis.indexedDB?.databases) return null;
    const info = (await indexedDB.databases()).find((d) => d.name === db);
    if (!info) return null; // never create Roblox's database: only read one that exists
    return new Promise<CryptoKey | null>((res) => {
      const r = indexedDB.open(db, info.version || 1);
      r.onerror = () => res(null);
      r.onupgradeneeded = () => { r.transaction?.abort(); res(null); };
      r.onsuccess = () => {
        try {
          const tx = r.result.transaction(store, "readonly"), g = tx.objectStore(store).get(key);
          g.onsuccess = () => { const k = (g.result as CryptoKeyPair | undefined)?.privateKey; res(k instanceof CryptoKey ? k : null); };
          g.onerror = () => res(null);
          tx.oncomplete = () => r.result.close();
        } catch { r.result.close(); res(null); }
      };
    });
  })().catch(() => null);
}
/** x-bound-auth-token for one request, or {} when this browser has no Roblox key pair. */
export async function boundAuthHeader(url: string, method: string, body: string, key: CryptoKey | null, now = Date.now()): Promise<Record<string, string>> {
  if (!key) return {};
  const enc = new TextEncoder(), ts = String(Math.floor(now / 1000)), M = method.toUpperCase();
  const hash = b64(await crypto.subtle.digest("SHA-256", enc.encode(body)));
  const sign = async (s: string) => b64(await crypto.subtle.sign(ECDSA, key, enc.encode(s)));
  const [a, b] = await Promise.all([sign([hash, ts, url, M].join("|")), sign(["", ts, url, M].join("|"))]);
  return { "x-bound-auth-token": ["v1", hash, ts, a, b].join("|") };
}

/** A v4 UUID (crypto.randomUUID needs a secure context; getRandomValues does not). */
const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
const within = <T>(p: Promise<T>, ms: number, dflt: T) => {
  let t = 0;
  return Promise.race([p, new Promise<T>((r) => { t = setTimeout(() => r(dflt), Math.max(0, ms)); })]).finally(() => clearTimeout(t));
};
async function hbaFetch(url: string, method: "GET" | "POST", body: string | undefined, token: string, signal: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { ...(await boundAuthHeader(url, method, body ?? "", await hbaKey())) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token && method === "POST") headers["X-CSRF-TOKEN"] = token;
  // Content-script fetches from www.roblox.com carry the page's origin and Referer (https://www.roblox.com/...), like Roblox's own launcher.
  return fetch(url, { method, credentials: "include", headers, body, signal, cache: "no-store" });
}

/** A fresh authentication ticket, or null (signed out, refused, missing header, or later than `until`). Never logged or kept. */
export async function fetchTicket(until = Date.now() + TICKET_BUDGET_MS): Promise<string | null> {
  const ctl = new AbortController();
  const stop = setTimeout(() => ctl.abort(), Math.max(0, until - Date.now()));
  try {
    const assertion = (async () => {
      const r = await hbaFetch(ASSERTION_URL, "GET", undefined, "", ctl.signal);
      const j = r.ok ? await r.json() as { clientAssertion?: unknown } : null;
      return typeof j?.clientAssertion === "string" ? JSON.stringify({ clientAssertion: j.clientAssertion }) : "{}";
    })().catch(() => "{}");
    const body = await within(assertion, Math.min(ASSERTION_MS, until - Date.now()), "{}");
    let r = await hbaFetch(TICKET_URL, "POST", body, csrf(), ctl.signal);
    const fresh = r.status === 403 ? r.headers.get("x-csrf-token") : null;
    if (fresh) r = await hbaFetch(TICKET_URL, "POST", body, fresh, ctl.signal); // CSRF handshake: once
    return r.ok ? ticketFrom(r.headers) : null;
  } catch { return null; } finally { clearTimeout(stop); }
}

/** Start the target: called from a trusted click (shared/launch.ts joinGame). The ticket request starts NOW, alongside whatever the
 *  caller still has to look up (target may be a promise); a target that resolves to null launches nothing. */
export async function launch(target: JoinTarget | null | PromiseLike<JoinTarget | null>, opts: { started?: number; fallback?: (t: JoinTarget) => void } = {}): Promise<LaunchResult> {
  const started = opts.started ?? Date.now();
  const ticket = fetchTicket(started + TICKET_BUDGET_MS);
  const t = await Promise.resolve(target).catch(() => null);
  if (!validTarget(t)) return "none";
  const tk = await ticket;
  if (tk) {
    try {
      openUri(playerUri(t, { ticket: tk, launchTime: Date.now(), browserTrackerId: browserTrackerId(), joinAttemptId: uuid(), ...pageLaunchData() }));
      return "player";
    } catch { /* never a silent no-op: the deep link below */ }
  }
  if (opts.fallback) opts.fallback(t); else { const u = fallbackUrl(t); if (!u) return "none"; openUri(u); }
  return "fallback";
}
