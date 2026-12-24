// What the tool groups are built from. A read gives Roblox's data or throws the finished answer (a Failure), so an action reads top to bottom
// and stops at the first thing that is wrong. Never use the throwing reads inside spend(): there only `request` may be called.
import type { StagedFile } from "../worker/files";
import { host } from "../worker/host";
import { type Answer, type Fetch, form, type Init, refusal, request, requestError } from "../worker/roblox";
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
  return settle(() => tools[op]![p.action as string]!(p, f, p.action as string));
};
async function settle(go: () => unknown): Promise<Result> { try { const r = await go(); return isResult(r) ? r : ok(r); } catch (e) { return isFail(e) ? e : requestError(e); } }
/** For the older tools: every op is one action. */
export const plain = (tools: Readonly<Record<string, (p: Obj, f: Fetch) => unknown>>) => async (op: string, p: Obj, f: Fetch): Promise<Result> =>
  Object.hasOwn(tools, op) ? settle(() => tools[op]!(isObj(p) ? p : {}, f)) : fail("unknown_op", `Unknown op ${op}.`);

/** For groups that take a file: the staged file first, even for a dry run or a call that is refused, so it never keeps a place. `p.file` is then the file. */
export const withFile = (run: ReturnType<typeof runner>): ReturnType<typeof runner> => async (op, p, f) => {
  if (!isObj(p) || p.file === undefined) return run(op, p, f);
  const file = await host().takeFile(p.file);
  return isFail(file) ? file : run(op, { ...p, file }, f);
};
export const fileOf = (p: Obj): StagedFile | null => isObj(p.file) && p.file.blob instanceof Blob ? p.file as StagedFile : null;

export function stop(code: string, error: string, details?: unknown): never { throw fail(code, error, details); }
/** The arguments are wrong. */
export function wrong(error: string): never { throw bad(error); }
/** The value, or stops with it. */
export function must<T>(v: T | Failure): T { if (isFail(v)) throw v; return v; }
export const check = (f: Failure | null): void => { if (f) throw f; };

// ── arguments ──
/** The text itself, or "" for anything else. */
export const str = (v: unknown): string => typeof v === "string" ? v : "";
/** Text with digits is null too: a missing amount must not become a number. */
export const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
/** In small letters: the record of payments compares these, and two spellings must not look like two items. */
export const uuid = (v: unknown): string | null => typeof v === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v) ? v.toLowerCase() : null;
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
/** The answer must be an object. Still a Failure and not a throw: some reads may fail without ending the action. */
export async function askObject(url: string, f: Fetch, init?: Init): Promise<{ ok: true; data: Obj } | Failure> {
  const r = await ask(url, f, init);
  return !r.ok ? r : isObj(r.data) ? { ok: true, data: r.data } : fail("bad_response", "Roblox did not return the expected object.");
}
export async function get(url: string, f: Fetch, init?: Init): Promise<unknown> { const r = await ask(url, f, init); if (!r.ok) throw r; return r.data; }
export const objectOf = (r: { ok: boolean; data?: unknown }): Obj => r.ok && isObj(r.data) ? r.data : {};
/** The signed-in user. */
export const me = async (f: Fetch): Promise<number> => must(await whoAmI(f));
export const userOr = async (p: Obj, f: Fetch): Promise<number> => posInt(p.userId) ?? me(f);

export type Rows = { rows: Obj[]; nextCursor: string | null; rateLimited?: boolean };
/** A list that comes in pages, at most `max` of them. `nextCursor`: there is more, from here on. `rateLimited`: Roblox cut it short, so no sum over it is complete. */
export async function pages(base: string, f: Fetch, max: number, cursor = "", key = "data"): Promise<Rows> {
  const rows: Obj[] = [], used = new Set<string>();
  let at = cursor;
  for (let n = 0; n < max; n++) {
    const r = await request(at ? `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(at)}` : base, { patience: 10_000 }, f); // one or two short pauses
    if (r.status === 429 && rows.length) return { rows, nextCursor: at, rateLimited: true };
    if (!r.ok) throw refusal(r);
    const data = isObj(r.data) ? r.data : {}, list = data[key];
    if (!Array.isArray(list)) stop("bad_response", "Roblox did not return the expected list.");
    rows.push(...list.filter(isObj));
    used.add(at); at = str(data.nextPageCursor);
    if (!at || used.has(at)) return { rows, nextCursor: null }; // the end, or a list that runs in a circle
  }
  return { rows, nextCursor: at || null };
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

// ── requests as data: one table line per action ──
export type Req = { method: string; url: string; body?: unknown; /** Sent as multipart. A file is [Blob, name]. */ form?: Obj };
export const req = (method: string, url: string, body?: unknown): Req => ({ method, url, ...(body === undefined ? {} : { body }) });
export const transmit = (r: Req, f: Fetch, code: { twoStepCode?: string } = {}): Promise<Answer> => r.form ? form(r.url, r.form, f, { method: r.method, ...code }) : request(r.url, { method: r.method, body: r.body, ...code }, f);
/** The exact request, unsent; a file only by its name. */
export const unsent = (r: Req, extra: Obj = {}): Obj => r.form
  ? { dryRun: true, method: r.method, url: r.url, form: Object.fromEntries(Object.entries(r.form).map(([k, v]) => [k, Array.isArray(v) && v[0] instanceof Blob ? `<file ${String(v[1])}>` : v])), ...extra }
  : dry(r.method, r.url, r.body, extra);
/** Sends and gives Roblox's own answer. */
export async function sent(r: Req, p: Obj, f: Fetch): Promise<unknown> { const a = await transmit(r, f, twoStep(p)); if (!a.ok) throw refusal(a); return a.data ?? {}; }
/** The action is one request. dryRun shows it, unless it only reads. */
export const call = (make: (p: Obj, f: Fetch) => Req | Promise<Req>): Action => async (p, f) => { const r = await make(p, f); return p.dryRun === true && r.method !== "GET" ? unsent(r) : sent(r, p, f); };
/** The same for several requests, one after the other. `end` makes the answer from all of theirs. */
export const calls = (make: (p: Obj) => Req[], end: (p: Obj, answers: unknown[]) => unknown): Action => async (p, f) => {
  const list = make(p), answers: unknown[] = [];
  if (p.dryRun === true) return { dryRun: true, requests: list };
  for (const r of list) {
    try { answers.push(await sent(r, p, f)); } catch (e) { // say what is done already
      if (!answers.length) throw e;
      const x = isFail(e) ? e : requestError(e); throw { ...x, error: `${x.error} ${answers.length} of ${list.length} parts were done before this.` };
    }
  }
  return end(p, answers);
};
