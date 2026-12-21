// Removing several friends, one at a time. The list is fixed when the run starts. No request is ever sent twice unless Roblox said "too many".
import { id as idOf, isObj, list, text } from "../data/read";

/** `flagged`: Roblox's own row says the account is banned or deleted. Names are often empty: ask for them by id. */
export type Friend = { id: number; name: string; displayName: string; flagged?: boolean };
export function normalizeFriends(raw: unknown): Friend[] {
  const seen = new Set<number>();
  return list(raw).filter(isObj).flatMap((f) => {
    const id = idOf(f["id"]), name = text(f["name"]);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, displayName: text(f["displayName"]) || name, ...(f["isBanned"] === true || f["isDeleted"] === true ? { flagged: true } : {}) }];
  });
}
/** `unknown`: no clear answer came back, so it may have worked. */
export type BulkResult = { done: number[]; failed: { id: number; status: number }[]; unknown?: number[]; skipped: number[] };
type Refusal = { status?: number; retryAfter?: number } | null;
export type BulkOptions = {
  delayMs?: number; maxRetries?: number; sleep?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
  /** After each person who is really gone, so a closed tab does not forget it. */
  onDone?: (id: number) => Promise<unknown> | void;
  /** Asked right before every single request. */
  stopped?: () => boolean;
};

/** The people a confirm lists and a run acts on: picked ids that are in Roblox's own friends list, in its order. */
export function resolveSelection<F extends { id: number }>(friends: readonly F[], picked: Iterable<number>): F[] {
  const ids = new Set(picked);
  return friends.filter((f) => ids.has(f.id));
}

/** Waits between people, backs off on 429, ends on 401 (another account, or signed out) and as soon as `stopped` says so. */
export async function runBulkUnfriend(ids: readonly number[], act: (id: number) => Promise<unknown>, o: BulkOptions = {}): Promise<BulkResult> {
  const { delayMs = 600, maxRetries = 4, sleep = (ms) => new Promise<void>((r) => setTimeout(r, ms)) } = o;
  const res: BulkResult = { done: [], failed: [], skipped: [] }, people = [...new Set(ids)];
  let over = false;
  for (const [n, id] of people.entries()) {
    if (n && !over) await sleep(delayMs);
    for (let tries = 0; ; tries++) {
      over ||= o.stopped?.() ?? false;
      if (over) { res.skipped.push(id); break; }
      try { await act(id); res.done.push(id); } catch (e) {
        const { status = 0, retryAfter = 0 } = (e as Refusal) ?? {};
        if (status === 429 && tries < maxRetries) { await sleep(retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** tries); continue; }
        if (status) res.failed.push({ id, status }); else (res.unknown ??= []).push(id);
        over = status === 401;
        break;
      }
      await o.onDone?.(id);
      break;
    }
    if (!over) o.onProgress?.(n + 1, people.length);
  }
  return res;
}
