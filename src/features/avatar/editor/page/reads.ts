// When the editor reads your avatar: once to start, and again while it is open. The first read decides if there is an editor at all (decision 46); a later one
// that fails changes nothing.
import { report } from "../../../../core";
import { UnreadableError } from "../../look/read";
import type { Life } from "../../net";
import { waitText } from "../../view.shared";
import type { Say } from "../link";
import { docNow } from "./now";
import type { Doc, Store } from "./state";

/** Why the avatar could not be read, in one sentence. */
function reason(x: unknown): string {
  if (x instanceof UnreadableError) return x.message;
  const status = Number((x as { status?: unknown } | null)?.status) || 0;
  return waitText(x).trim() || (status === 401 ? "Roblox says you are not signed in." : status ? `Roblox answered with an error (${status}).` : "Roblox did not answer.");
}
/** A Save reads for itself. */
export function reader(life: Life, me: number, store: Store, host: (s: Say) => void) {
  let asked = 0;
  return {
    /** The one the editor starts with. `rules`: what has to be there with it; it must not reject. False: no avatar, and Roblox's own editor comes back with the reason. */
    async first(rules: Promise<unknown>): Promise<boolean> {
      let doc: Doc;
      try { [doc] = await Promise.all([docNow(life, me), rules]); } catch (x) {
        if (!life.signal.aborted) { report("avatar editor", x); host({ rxEditor: "unread", why: reason(x) }); }
        return false;
      }
      store.reset(doc);
      return true;
    },
    /** Any later one. When it fails, the draft stays as it is and so does the editor. Only the newest answer counts. */
    async again(had?: Doc): Promise<void> {
      if (!store.ready) return;
      const n = ++asked, now = await docNow(life, me, had).catch(() => null);
      if (now && n === asked) store.follow(now);
    },
    /** A Save starts: what was asked before it is old. */
    stale(): void { asked++; },
  };
}
