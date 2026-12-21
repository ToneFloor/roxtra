// One request to Roblox as the signed-in account, for a remote call. It keeps what a chat needs and the page's request layer hides: the raw
// status, the challenge headers, multipart, and one answer to a 2-step challenge. Every call brings its own `fetch`, bound to one login (call.ts).
import { loginMark } from "./accounts";
import { fail, isObj, type Failure, type Obj, posInt } from "./value";

/** `pause`: wait without keeping the account queue (queue.ts). */
export type Fetch = typeof fetch & { pause?: (ms: number) => Promise<void> };
export const pause = (f: Fetch, ms: number): Promise<void> => f.pause ? f.pause(ms) : new Promise((r) => setTimeout(r, ms));

export type Answer = {
  status: number; ok: boolean; contentType: string | null; headerCsrf: string | null;
  challengeId: string | null; challengeType: string | null; challengeMetadata: string | null;
  retryAfter?: string;
  /** A twoStepCode was given and Roblox refused it, or the challenge could not be finished. */
  twoStepError?: string;
  data: unknown;
};
export type Init = {
  method?: string; /** JSON, or FormData. */ body?: unknown; headers?: Record<string, string>; csrf?: boolean;
  /** Answers one 2-step challenge. Never stored. */ twoStepCode?: string;
  timeoutMs?: number;
  /** For endpoints that throttle hard: keep waiting on 429 for up to this long in total, at most 8 s at a time. */ patience?: number;
};

export class BadUrl extends Error {}
/** https, roblox.com or under it, no login inside the address. */
export function isRobloxUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  return u.protocol === "https:" && !u.username && !u.password && (u.hostname === "roblox.com" || u.hostname.endsWith(".roblox.com")) ? u : null;
}

const tokens = new Map<string, string>(); // CSRF, per login
function remember(mark: string, token: string): void {
  tokens.delete(mark); tokens.set(mark, token);
  if (tokens.size > 12) tokens.delete(tokens.keys().next().value!);
}

/** What Roblox asked us to wait, or null. */
const askedMs = (h: string | null): number | null => {
  const ms = h === null ? NaN : Number.isFinite(Number(h)) ? Number(h) * 1000 : Date.parse(h) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
};
/** How long to wait before try `n` + 1, or null to stop. Never less than Roblox asked. */
function nextWait(n: number, asked: number | null, patience: number | undefined, waited: number): number | null {
  if (patience === undefined) { const ms = (asked ?? 500 * 2 ** n) + Math.floor(Math.random() * 200); return n < 2 && ms <= 5200 ? ms : null; }
  const ms = Math.max(asked ?? 0, 1000 * 2 ** n);
  return n < 4 && ms <= 8000 && waited + ms <= patience ? ms : null;
}

export async function request(address: string, init: Init, f: Fetch): Promise<Answer> {
  const url = isRobloxUrl(address);
  // "." and ".." would be folded into another path, and encodeURIComponent leaves dots alone
  if (!url || /\/(\.|%2e){1,2}([/\\?#]|$)/i.test(address)) throw new BadUrl();
  const method = (init.method ?? "GET").toUpperCase(), csrf = init.csrf ?? method !== "GET";
  const body = init.body === undefined || init.body instanceof FormData ? init.body : JSON.stringify(init.body); // fetch writes the multipart boundary itself
  const mark = csrf ? await loginMark() : null;
  let token = mark ? tokens.get(mark) : undefined, renewed = false, tries = 0, waited = 0, proof: Record<string, string> = {}, twoStepError: string | undefined;
  for (;;) {
    const headers: Record<string, string> = { accept: "application/json" };
    for (const [k, v] of Object.entries(init.headers ?? {})) if (typeof v === "string") headers[k.toLowerCase()] = v;
    Object.assign(headers, proof);
    if (typeof body === "string") headers["content-type"] ??= "application/json";
    if (token) headers["x-csrf-token"] = token;
    const res = await f(url.href, { method, credentials: "include", cache: "no-store", redirect: "error", headers, body, signal: AbortSignal.timeout(init.timeoutMs ?? 15_000) });
    const get = (h: string) => res.headers.get(h), fresh = get("x-csrf-token"), retryAfter = get("retry-after");
    const challengeId = get("rblx-challenge-id"), challengeType = get("rblx-challenge-type"), challengeMetadata = get("rblx-challenge-metadata"), text = await res.text();
    if (challengeId || challengeType) {
      if (res.status === 403 && challengeId && /twostep/i.test(challengeType ?? "") && init.twoStepCode && !proof["rblx-challenge-id"] && !twoStepError) {
        const r = await answerTwoStep(challengeId, challengeMetadata, init.twoStepCode, f);
        if (typeof r !== "string") { proof = r; continue; }
        twoStepError = r;
      }
    } else if (csrf && res.status === 403 && fresh && !renewed) {
      renewed = true; token = fresh;
      if (mark) remember(mark, fresh);
      continue;
    } else if (res.status === 429 || (method === "GET" && res.status >= 500)) { // a write that got a 5xx may have worked: never sent again
      const ms = nextWait(tries++, askedMs(retryAfter), res.status === 429 ? init.patience : undefined, waited);
      if (ms !== null) { waited += ms; await pause(f, ms); continue; }
    }
    let data: unknown = null;
    if (text) try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, ok: res.ok, contentType: get("content-type"), headerCsrf: fresh, challengeId, challengeType, challengeMetadata, ...(retryAfter ? { retryAfter } : {}), ...(twoStepError ? { twoStepError } : {}), data };
  }
}

const UNREADABLE = "Roblox sent a 2-step challenge ROXTRA cannot read.";
/** Verify the authenticator code against the inner challenge, then continue the outer one. The proof headers, or why not.
 *  Authenticator app only: codes by email and SMS need a "send me one" step first. */
async function answerTwoStep(challengeId: string, metadata: string | null, code: string, f: Fetch): Promise<Record<string, string> | string> {
  if (!/^\d{6}$/.test(code)) return "twoStepCode must be the 6-digit code from the authenticator app.";
  let meta: unknown = null;
  try { meta = JSON.parse(atob(metadata ?? "")); } catch { /* below */ }
  const userId = isObj(meta) ? posInt(meta.userId) : null;
  if (!isObj(meta) || !userId || typeof meta.challengeId !== "string" || !meta.challengeId) return UNREADABLE;
  const inner = meta.challengeId, { actionType } = meta;
  const v = await request(`https://twostepverification.roblox.com/v1/users/${userId}/challenges/authenticator/verify`, { method: "POST", body: { challengeId: inner, actionType, code } }, f);
  const verificationToken = v.ok && isObj(v.data) && v.data.verificationToken;
  if (typeof verificationToken !== "string" || !verificationToken) return "Roblox refused the 2-step code (wrong or expired).";
  const done = JSON.stringify({ verificationToken, rememberDevice: false, challengeId: inner, actionType });
  const c = await request("https://apis.roblox.com/challenge/v1/continue", { method: "POST", body: { challengeId, challengeType: "twostepverification", challengeMetadata: done } }, f);
  if (!c.ok) return `Roblox did not accept the 2-step verification (${c.status}).`;
  return { "rblx-challenge-id": challengeId, "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": btoa(done) };
}

/** Multipart. A field is a string, a Blob (sent under its own name), [Blob, file name], or anything else as JSON text. */
export function form(url: string, fields: Record<string, unknown>, f: Fetch, init: Omit<Init, "body"> = {}): Promise<Answer> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (Array.isArray(v) && v[0] instanceof Blob) body.append(k, v[0], String(v[1]));
    else if (v instanceof Blob) body.append(k, v, k);
    else body.append(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  return request(url, { method: "POST", timeoutMs: 85_000, ...init, body }, f); // 20 MB takes longer than 15 s; the whole call has 105 s
}

const CAPTCHA = "Roblox wants a captcha for this action. It cannot be solved remotely: the user must do it on roblox.com.";
/** Roblox wants the person: 2-step, a refused code, a captcha, or something else. Null: no challenge. */
export function challengeOf(r: Pick<Answer, "status" | "data"> & Partial<Answer>): Failure | null {
  const { status, data } = r, type = r.challengeType ?? "", details = { status, challengeId: r.challengeId, challengeType: r.challengeType, challengeMetadata: r.challengeMetadata, data };
  if (r.twoStepError) return fail("two_step_failed", `${r.twoStepError} Ask the user for a fresh code and retry.`, details);
  if (status === 403 && (r.challengeId || type)) {
    if (/twostep|2step/i.test(type)) return fail("challenge", "Roblox wants 2-Step Verification for this action. If this tool takes twoStepCode, ask the user for the 6-digit code from their authenticator app and call again with it. Otherwise the user does this action on roblox.com.", details);
    return /captcha/i.test(type) ? fail("captcha", CAPTCHA, details) : fail("challenge", `Roblox requires a verification challenge (${type || "unknown type"}) for this action.`, details);
  }
  // older endpoints say it in the body
  return (status === 403 || status === 429) && /captcha/i.test(typeof data === "string" ? data : JSON.stringify(data ?? "")) ? fail("captcha", CAPTCHA, details) : null;
}
export const httpError = (r: Answer, extra: Obj = {}): Failure =>
  fail("http_error", `Roblox answered ${r.status}.`, { status: r.status, data: r.data, ...(r.retryAfter ? { retryAfter: r.retryAfter } : {}), ...extra });
/** A failed answer as a Failure. */
export const refusal = (r: Answer, extra?: Obj): Failure => challengeOf(r) ?? httpError(r, extra);

const named = (e: unknown): string => e instanceof Error ? e.name : "";
/** The request never left this computer, so nothing can have happened. */
export const notSent = (e: unknown): boolean => named(e) === "NotSentError" || e instanceof BadUrl;
export function requestError(e: unknown): Failure {
  if (named(e) === "AbortError" || named(e) === "NotSentError") return fail("aborted", (e as Error).message);
  if (named(e) === "TimeoutError") return fail("timeout", "Roblox timed out. Check write status before retrying.");
  return e instanceof BadUrl ? fail("bad_url", "Only https://roblox.com URLs are allowed.") : fail("error", e instanceof Error ? e.message : "Roblox request failed.");
}
