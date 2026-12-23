// When the editor reads your avatar: once to start, and again while it is open. The first read decides if there is an editor at all (decision 46); a later one
// that fails changes nothing.
import { report } from "../../../../core";
import { passes } from "../../../../core/again";
import { UnreadableError } from "../../look/read";
import { sleep, type Life } from "../../net";
import { waitText } from "../../view.shared";
import type { Say } from "../link";
import { docNow } from "./now";
import type { Doc, Store } from "./state";

/** ms before the first read asks again. After the last one, when Roblox wants a longer wait, or after LATE seconds in all, its own editor is the better answer. */
const AGAIN = [2000, 4000, 8000], LONGEST = 10_000, LATE = 30;
/** Why the avatar could not be read, in one sentence. */
function reason(x: unknown): string {
  if (x instanceof UnreadableError) return x.message;
  const status = Number((x as { status?: unknown } | null)?.status) || 0;
  return waitText(x).trim() || (status === 401 ? "Roblox says you are not logged in." : status ? `Roblox answered with an error (${status}).` : "Roblox did not answer.");
}
/** A Save reads for itself. */
export function reader(life: Life, me: number, store: Store, host: (s: Say) => void) {
  let asked = 0;
  return {
    /** The one the editor starts with. `rules`: what has to be there with it; it must not reject. False: no avatar, and Roblox's own editor comes back with the reason. */
    async first(rules: Promise<unknown>): Promise<boolean> {
      const late = new AbortController(), short = { signal: AbortSignal.any([life.signal, late.signal]) }, over = new Promise((ok) => late.signal.addEventListener("abort", ok));
      let doc: Doc | null = null, left = LATE;
      const clock = setInterval(() => { if (!document.hidden && !--left) late.abort(); }, 1000); // a read waits until somebody looks at the tab, so this does too
      try {
        for (const ms of [...AGAIN, Infinity]) {
          try { [doc] = await Promise.all([docNow(short, me), Promise.race([rules, over])]); break; } catch (x) {
            if (life.signal.aborted) return false;
            const { status, retryAfter } = x as { status?: number; retryAfter?: number | null }, wait = Math.max(ms, (retryAfter ?? 0) * 1000); // no status: too late, or an answer that can't be read, and the next one would be the same
            if (status === undefined || !passes(x) || wait > LONGEST) { report("avatar editor", x); host({ rxEditor: "unread", why: reason(x) }); return false; }
            await sleep(short, wait).catch(() => {});
          }
        }
      } finally { clearInterval(clock); }
      store.reset(doc!);
      return true;
    },
    /** Any later one. Rejects when it fails: the draft stays as it is and so does the editor. Only the newest answer counts. */
    async again(had?: Doc): Promise<void> {
      const n = ++asked, now = await docNow(life, me, had);
      if (n === asked) store.follow(now);
    },
    /** A Save starts: what was asked before it is old. */
    stale(): void { asked++; },
  };
}
