// What the tool groups are built from. A read gives Roblox's data or throws the finished answer (a Failure), so an action reads top to bottom
// and stops at the first thing that is wrong. Never use the throwing reads inside spend(): there only `request` may be called.
import { type Answer, type Fetch, type Init, refusal, request, requestError } from "../worker/roblox";
import { bad, clampLimit, fail, type Failure, isFail, isObj, type Obj, ok, posInt, type Result } from "../worker/value";
import { me as whoAmI } from "../worker/who";

export type Action = (p: Obj, f: Fetch, action: string) => unknown;
/** Op -> its actions. An action returns the data for the chat, or a whole Result. */
export type Tools = Readonly<Record<string, Readonly<Record<string, Action>>>>;
const isResult = (v: unknown): v is Result => isObj(v) && (v.ok === true || v.ok === false) && ("data" in v || "error" in v);

export const runner = (tools: Tools) => async (op: string, p: Obj, f: Fetch): Promise<Result> => {
  if (!Object.hasOwn(tools, op)) return bad(`Unknown op ${op}.`);
  if (!isObj(p) || typeof p.action !== "string") return bad("action is required.");
  if (!Object.hasOwn(tools[op]!, p.action)) return bad(`Unknown action ${p.action}.`);
  try { const r = await tools[op]![p.action]!(p, f, p.action); return isResult(r) ? r : ok(r); } catch (e) { return isFail(e) ? e : requestError(e); }
};

export function stop(code: string, error: string, details?: unknown): never { throw fail(code, error, details); }
/** The arguments are wrong. */
export function wrong(error: string): never { throw bad(error); }
/** The value, or stops with it. */
export function must<T>(v: T | Failure): T { if (isFail(v)) throw v; return v; }
export const check = (f: Failure | null): void => { if (f) throw f; };

// ── arguments ──
export const str = (v: unknown): string => typeof v === "string" ? v : "";
export const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = (v: unknown): string | null => typeof v === "string" && UUID.test(v) ? v : null;
export const idOf = (p: Obj, key: string): number => posInt(p[key]) ?? wrong(`${key} must be a positive integer.`);
/** A list of ids: all of it or an error. Leaving some out without a word would do something else than asked. */
export function idList(p: Obj, key: string, max = 100): number[] {
  const list = Array.isArray(p[key]) ? (p[key] as unknown[]).map(posInt) : [];
  if (list.includes(null) || list.length > max) wrong(`${key} must list at most ${max} ids.`);
  return [...new Set(list as number[])];
}
/** The next page size Roblox allows. */
export const pageSize = (v: unknown, allowed: readonly number[], def: number): number => allowed.find((n) => n >= clampLimit(v, def, allowed.at(-1))) ?? allowed.at(-1)!;
export function twoStep(p: Obj): { twoStepCode?: string } {
  if (p.twoStepCode === undefined) return {};
  return typeof p.twoStepCode === "string" && /^\d{6}$/.test(p.twoStepCode) ? { twoStepCode: p.twoStepCode } : wrong("twoStepCode must be the 6-digit code from the authenticator app.");
}

// ── reads ──
export async function ask(url: string, f: Fetch, init: Init = {}): Promise<{ ok: true; data: unknown } | Failure> {
  let r: Answer; try { r = await request(url, init, f); } catch (e) { return requestError(e); }
  return r.ok ? { ok: true, data: r.data } : refusal(r);
}
export async function get(url: string, f: Fetch, init?: Init): Promise<unknown> { const r = await ask(url, f, init); if (!r.ok) throw r; return r.data; }
export const objectOf = (r: { ok: boolean; data?: unknown }): Obj => r.ok && isObj(r.data) ? r.data : {};
/** The signed-in user. */
export const me = async (f: Fetch): Promise<number> => must(await whoAmI(f));
export const userOr = async (p: Obj, f: Fetch): Promise<number> => posInt(p.userId) ?? me(f);

export type Rows = { rows: Obj[]; nextCursor: string | null; rateLimited?: boolean };
/** Follows `key`/nextPageCursor. Transaction records throttle hard: it waits, and a list cut short by it says so. */
export async function pages(base: string, f: Fetch, max: number, cursor = "", key = "data"): Promise<Rows> {
  const rows: Obj[] = [];
  let next: string | null = cursor || null;
  for (let i = 0; i < max; i++) {
    const r = await request(next ? `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(next)}` : base, { patience: 14_000 }, f), d = r.data;
    if (!r.ok) { if (r.status === 429 && rows.length) return { rows, nextCursor: next, rateLimited: true }; throw refusal(r); }
    if (!isObj(d) || !Array.isArray(d[key])) stop("bad_response", "Roblox did not return the expected list.");
    rows.push(...(d[key] as unknown[]).filter(isObj));
    next = str(d.nextPageCursor) || null;
    if (!next) break;
  }
  return { rows, nextCursor: next };
}
export const more = (r: Rows): Obj => ({ ...(r.nextCursor ? { nextCursor: r.nextCursor } : {}), ...(r.rateLimited ? { rateLimited: true } : {}) });

// ── writes that cost nothing ──
export const dry = (method: string, url: string, body?: unknown, extra: Obj = {}): Obj => ({ dryRun: true, method, url, ...(body !== undefined ? { body } : {}), ...extra });
/** dryRun gives the exact request. Otherwise it is sent once. */
export async function send(p: Obj, f: Fetch, method: string, url: string, body?: unknown, extra: Obj = {}): Promise<Obj> {
  const code = twoStep(p);
  return p.dryRun === true ? dry(method, url, body, extra) : { done: true, ...extra, result: await get(url, f, { method, body, ...code }) };
}
/** One request, as an action. */
export const reads = (url: (p: Obj) => string): Action => (p, f) => get(url(p), f);
