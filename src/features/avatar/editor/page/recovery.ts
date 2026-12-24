// Unsaved work survives a closed tab. One copy per account, in the shape 0.8.0 wrote, and next to it what Roblox had then: so only the changes come back,
// on top of what is worn now.
import { many } from "../../../../core/format";
import { readFor, scoped, update, updateFor } from "../../../../core/store";
import { toast } from "../../../../ui/toast.shared";
import { openSaved, savedForm, type LocalJson } from "../engine/pack";
import type { Editor } from "./app";
import { ApiError } from "./net";
import { changeCount, onto, type Doc } from "./state";

const KEY = "rxav.recovery-outfit", BASE = "rxav.recovery-base", WAIT = 150; // no longer: a tab that closes or goes to another page gives no time to write
const asRecord = (v: unknown): LocalJson | null => { try { const j = (typeof v === "string" ? JSON.parse(v) : v) as LocalJson | null; return j && typeof j === "object" && typeof j.buffer === "string" ? j : null; } catch { return null; } };
let mine = 0, write = (): Promise<void> => Promise.resolve();
/** Writes changes that still wait, before the user goes to Roblox's editor. Rejects when they couldn't be kept. */
export const keepNow = (): Promise<void> => write();
let offered = { close() {} };
/** After a Save the offer goes, and the copy with it. */
export const cleared = (e: Editor): Promise<void> => { offered.close(); return forget(e); };
/** Unless the user went on changing things meanwhile. */
async function forget(e: Editor): Promise<void> {
  if (e.store.dirty.length) return;
  await updateFor(e.me, [KEY, BASE], (have) => { const r = asRecord(have[KEY]); return r && (r.date === mine || !mine) ? { [KEY]: null, [BASE]: null } : null; }).catch(() => {});
}
/** 0.8.0 kept one copy for everybody on this computer. It moves to its owner. Someone else's stays where it is, and is never shown. */
async function adopt(me: number): Promise<void> {
  const own = scoped(KEY, me);
  await update([KEY, own], (have) => { const r = asRecord(have[KEY]); return r && !have[own] && (!r.creator || r.creator === me) ? { [own]: have[KEY], [KEY]: null } : null; }).catch(() => {});
}
export async function offerRecovery(e: Editor): Promise<void> {
  const { store, ctx } = e;
  await adopt(e.me);
  const kept: Record<string, unknown> = await readFor(e.me, [KEY, BASE]).catch(() => ({})), have = asRecord(kept[KEY]), then = asRecord(kept[BASE]);
  let t = 0, last = Promise.resolve();
  const keep = async () => {
    if (!e.prefs?.recovery || !store.ready) return;
    if (!store.dirty.length) return mine ? forget(e) : undefined; // not the copy of last time: that is still being offered
    const j = savedForm(store.doc, "Recovery", e.me), b = savedForm(store.saved, "Before", e.me);
    j.date = b.date = mine = Date.now();
    await updateFor(e.me, [KEY, BASE], () => ({ [KEY]: j, [BASE]: b }));
  };
  const run = () => { clearTimeout(t); t = 0; const one = last.then(keep); last = one.catch(() => {}); return one; };
  write = () => t || store.dirty.length ? run() : last;
  store.on((_, why) => { if (why === "live" || why === "saved") return; clearTimeout(t); t = window.setTimeout(() => void run().catch(() => {}), WAIT); }, ctx.signal);
  if (!have || !e.prefs?.recovery && !(await import("./stage").then((m) => m.readPrefs())).recovery) return;
  const offer = async (): Promise<void> => {
    try {
      const now = store.saved;
      const whole = async (j: LocalJson): Promise<Doc> => { const { look, bg } = await openSaved(j); return { bg, look: { ...look, colors: look.colors ?? now.look.colors, scales: look.scales ?? now.look.scales, type: look.type ?? now.look.type } }; };
      const d = await whole(have), from = then && then.date === have.date ? await whole(then) : now, back = () => onto(from, d, store.doc), n = changeCount(store.doc, back()); // the user may have gone on already: the new copy has this one's place by now, so it is offered all the same
      if (!n || ctx.signal.aborted) return;
      offered = toast({ text: `Last time you left ${many(n, "unsaved change")}`, ms: 0, action: { label: "Bring back", onPress: () => store.set(back(), "undo") } }); // it stays until the user answers, or saves
    } catch (x) { // an old record nobody can read any more: the next change writes over it
      if (x instanceof ApiError && !ctx.signal.aborted) offered = toast({ text: "Last time you left unsaved changes, but Roblox didn't say what the items are.", kind: "bad", ms: 0, action: { label: "Try again", onPress: () => void offer() } });
    }
  };
  await offer();
}
