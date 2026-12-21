// Who is signed in, for the worker, which has no page to look at. The answer is kept 10 minutes and only for the same login.
import { ApiError, read, type Life } from "./net";
import { userId } from "../store";

const UID = "rx.pt.uid", LAST = "rx.us.last", USERS = "rx.us.users", MARK = "rx.us.mark", KEEP_MS = 600_000; // UID in session storage, the others stay
/** The accounts area fills this in from `top()`. `mark`: a fingerprint of the login cookie, "" for none, null while logins are being swapped.
 *  `revision` changes with every swap. Until then nothing is kept and Roblox is asked every time. */
export const login: { mark(): Promise<string | null>; revision(): number } = { mark: async () => "", revision: () => 0 };
const gone: (() => void)[] = [];
/** After a swap: decide alarms again. Call it from `top()`. */
export const onForget = (run: () => void): void => { gone.push(run); };
let seen: { id: number; c: string } | null = null;

const unsure = () => new ApiError(0, "The login is changing");
/** The signed-in user. Rejects with ApiError: status 401 signed out, 0 not known right now. */
export async function account(life: Life, now = Date.now()): Promise<number> {
  const rev = login.revision(), got = (await chrome.storage.session.get(UID))[UID] as { id?: unknown; t?: number; c?: string } | undefined, mark = await login.mark();
  if (mark === null || rev !== login.revision()) throw unsure();
  const old = userId(got?.id);
  if (got && (!mark || got.c !== mark)) await forget();
  else if (old && now - (got?.t ?? 0) < KEEP_MS) { seen = { id: old, c: mark }; return old; }
  const id = await read(life, "https://users.roblox.com/v1/users/authenticated", { fresh: true, parse: (v) => { const n = userId((v as { id?: unknown } | null)?.id); if (!n) throw new ApiError(401, "Signed out"); return n; } });
  if (rev !== login.revision()) throw unsure();
  if (!mark) return id;
  if (await login.mark() !== mark) throw unsure();
  await chrome.storage.session.set({ [UID]: { id, t: now, c: mark } });
  if (rev !== login.revision()) throw unsure();
  seen = { id, c: mark };
  return id;
}
/** Keep the answer of account() as "who was here last", with its login, so known() can use it after a browser restart. */
export async function remember(uid: number): Promise<void> {
  const got = await chrome.storage.local.get([LAST, USERS, MARK]), users = Array.isArray(got[USERS]) ? [...new Set(got[USERS].map(userId).filter((n) => n !== null))] : [];
  const next: Record<string, unknown> = {};
  if (got[LAST] !== uid) next[LAST] = uid;
  if (!users.includes(uid)) next[USERS] = [...users, uid].slice(-50); // everyone seen here: alarms drop their old counts for all of them
  const m = got[MARK] as typeof seen | undefined;
  if (seen?.id === uid && (m?.id !== uid || m.c !== seen.c)) next[MARK] = seen;
  if (Object.keys(next).length) await chrome.storage.local.set(next);
}
/** Who was here last, only while the login is still that one. No request. null: ask account(). */
export async function known(): Promise<number | null> {
  const got = await chrome.storage.local.get([LAST, MARK]), id = userId(got[LAST]), m = got[MARK] as typeof seen | undefined;
  return id && m?.id === id && m.c && await login.mark() === m.c ? id : null;
}
export async function forget(): Promise<void> {
  seen = null;
  await chrome.storage.session.remove(UID); await chrome.storage.local.remove([LAST, MARK]);
  for (const run of gone) try { run(); } catch { /* the others still must hear it */ }
}
