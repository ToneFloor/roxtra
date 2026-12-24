// One call from the helper, start to answer: login binding, deadlines, queue, cache, activity list.
import { loginMark } from "./host";
import { cachedRead, invalidate } from "./cache";
import { callProblem, isWrite, targetOf, toolName, undoText } from "./calls";
import { dispatch, errorText } from "./dispatch";
import { type Guest, guestOf, guestStatus, guestTarget, limited, refused, wrongAccount } from "./guest";
import { dropFile, LOGIN_CHANGED, stageChunk, stagedLogin } from "./files";
import { record } from "./log";
import { alone, type Place, together } from "./queue";
import type { Fetch } from "./roblox";
import { fail, isFail, isObj, type Obj, ok, type Result } from "./value";

const END_MS = 105_000, LAST_WRITE_MS = 90_000; // the helper gives up at 120 s and later; the last 15 s are for the last request and its answer
const FRAME = 2 * 1024 * 1024; // a bigger native frame kills the host and every other call in it
const stop = (why: string, name = "AbortError") => { throw new DOMException(why, name); };

/** `fetch` for one call: only while the same login and the same bridge are there, and no new write near the end. */
function boundFetch(mark: string | null, connected: () => boolean, place?: Place): Fetch {
  const end = AbortSignal.timeout(END_MS), lastWrite = Date.now() + LAST_WRITE_MS; // by the clock: a timer may still sleep when the computer wakes up
  const one: typeof fetch = async (url, init) => {
    if (mark === null || await loginMark() !== mark) stop("Login unavailable or changed. Check the active account.");
    if (!connected()) stop("Bridge disconnected.");
    if (Date.now() > lastWrite && init?.method && init.method !== "GET") stop("ROXTRA reached its time limit before the next request. Check progress before continuing.", "NotSentError");
    end.throwIfAborted();
    return fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([end, init.signal]) : end });
  };
  return place ? Object.assign(((url, init) => place.fetching(() => one(url, init))) as typeof fetch, { pause: (ms: number) => place.pause(ms) }) : one;
}

// accounts.unlock: on top of the vault's own delay, five wrong tries in ten minutes. Kept in session storage, so a worker restart is no way round it.
const FAILS = "mcp.unlockFails", WINDOW = 10 * 60_000;
async function wrongTries(): Promise<number[]> {
  const v: unknown = (await chrome.storage.session.get(FAILS))?.[FAILS];
  return (Array.isArray(v) ? v : []).filter((t): t is number => typeof t === "number" && Date.now() - t < WINDOW);
}

async function run(op: string, params: unknown, write: boolean, connected: () => boolean, guest?: Guest): Promise<Result> {
  if (op === "meta.capabilities") return ok({});
  const problem = callProblem(op, params); if (problem) return fail("bad_params", problem);
  if (op === "accounts.unlock" && write) {
    const wrong = await wrongTries();
    if (wrong.length >= 5) return fail("rate_limited", "Too many wrong passphrases from the chat. Wait 10 minutes or unlock in ROXTRA's account switcher.");
    try { const r = await dispatch(op, params, fetch); if (r.ok) return r; throw r; } catch (e) { await chrome.storage.session.set({ [FAILS]: [...wrong, Date.now()] }); throw e; }
  }
  if (op.startsWith("accounts.")) return dispatch(op, params, fetch);
  const mark = await loginMark(), sentBy = stagedLogin(isObj(params) ? params.file : undefined);
  if (sentBy !== undefined && sentBy !== mark) return LOGIN_CHANGED; // never upload one account's file as another
  if (guest) { const wrong = await together((place) => wrongAccount(guest, boundFetch(mark, connected, place))); if (wrong) return wrong; } // before the cache, too
  if (write) {
    const f = boundFetch(mark, connected);
    return alone(async () => guest ? await wrongAccount(guest, f) ?? limited(guest, () => dispatch(op, params, f)) : dispatch(op, params, f));
  }
  return cachedRead(op, params, mark, () => together((place) => dispatch(op, params, boundFetch(mark, connected, place))));
}

/** `connected`: the bridge that asked is still the open one. The answer is null when it is not. */
export async function answerCall(op: string, given: unknown, connected: () => boolean, guest?: Guest): Promise<Result | null> {
  const started = Date.now(), write = isWrite(op, given);
  let params = given, r: Result;
  if (op === "apikeys.create" && isObj(given)) { const { savePath: _, ...rest } = given; params = rest; } // the helper's own file for the secret
  try {
    if (write) invalidate();
    r = await run(op, params, write, connected, guest);
  } catch (e) { r = isFail(e) ? e : { ok: false, ...(isObj(e) && e.code === "locked" ? { code: "locked" } : {}), error: errorText(e) }; } finally {
    if (write) invalidate();
    if (isObj(given)) dropFile(given.file);
  }
  const dry = isObj(given) && given.dryRun === true;
  void record({ t: new Date(started).toISOString(), tool: toolName(op), target: guest ? guestTarget(op, given) : targetOf(op, given), ...(guest ? { guest: guest.name } : {}), result: !r.ok ? "error" : dry ? "dry-run" : "ok",
    ...(!r.ok && r.code ? { code: r.code } : {}), ...(write && r.ok ? { undo: undoText(op, r) } : {}), ms: Date.now() - started }).catch(() => undefined);
  if (!connected()) return null;
  const size = JSON.stringify(r).length; // a character is one to three bytes: count exactly only when it could matter
  return size * 3 > FRAME && new TextEncoder().encode(JSON.stringify(r)).length > FRAME - 200 ? fail("too_large", "Reply too large. Use compact results or fewer pages.") : r;
}

/** A call from somebody the owner shares this account with: { guest, op, params }. Nothing in `params` can change who that is. */
export async function guestCall(m: unknown, connected: () => boolean): Promise<Result | null> {
  const g = isObj(m) ? guestOf(m.guest) : null;
  if (!g || !isObj(m) || typeof m.op !== "string") return fail("forbidden", "This guest is not set up right.");
  if (m.op === "guest.status") { const mark = await loginMark(); return ok(await together((place) => guestStatus(g, boundFetch(mark, connected, place)))); }
  const why = refused(g, m.op, m.params);
  if (!why) return answerCall(m.op, m.params, connected, g);
  void record({ t: new Date().toISOString(), tool: toolName(m.op).slice(0, 60), target: "", guest: g.name, result: "error", code: "forbidden", ms: 0 }).catch(() => undefined);
  return fail("forbidden", why);
}

/** Calls that are not a tool: file pieces, and the helper's report on a key call it ran itself. null: a normal call. */
export async function sideCall(op: unknown, params: unknown): Promise<Result | null> {
  switch (op) {
    case "file.chunk": return stageChunk(params, await loginMark());
    case "file.drop": dropFile(params); return ok({});
    case "meta.log": {
      const p: Obj = isObj(params) ? params : {}, { result } = p;
      if (typeof p.tool === "string" && /^roxtra_[a-z_]{1,60}$/.test(p.tool) && (result === "ok" || result === "error" || result === "dry-run")) void record({ t: new Date().toISOString(), tool: p.tool, target: targetOf("ops.node", p), result,
        ...(typeof p.code === "string" ? { code: p.code.slice(0, 40) } : {}), ms: Number.isSafeInteger(p.ms) ? p.ms as number : 0 }).catch(() => undefined);
      return ok({});
    }
    default: return null;
  }
}
