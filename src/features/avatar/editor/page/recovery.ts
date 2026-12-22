// Unsaved work survives a closed tab. One copy per account, in the shape 0.8.0 wrote, and next to it what Roblox had then: so only the changes come back,
// on top of what is worn now.
import { readFor, scoped, update, updateFor } from "../../../../core/store";
import type { Editor } from "./app";
import type { LocalJson } from "./engine";
import { changeCount, onto, type Doc } from "./state";

const KEY = "rxav.recovery-outfit", BASE = "rxav.recovery-base", WAIT = 800;
const asRecord = (v: unknown): LocalJson | null => { try { const j = (typeof v === "string" ? JSON.parse(v) : v) as LocalJson | null; return j && typeof j === "object" && typeof j.buffer === "string" ? j : null; } catch { return null; } };
let mine = 0;
/** After a Save: gone, unless the user went on changing things meanwhile. */
export async function cleared(e: Editor): Promise<void> {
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
    if (!store.dirty.length) return cleared(e);
    const d = store.doc, from = store.saved, engine = await e.stage.started, j = engine.pack(d, "Recovery", e.me), b = engine.pack(from, "Before", e.me);
    j.date = b.date = mine = Date.now();
    await updateFor(e.me, [KEY, BASE], () => ({ [KEY]: j, [BASE]: b }));
  };
  store.on((_, why) => { if (why === "live" || why === "saved") return; clearTimeout(t); t = window.setTimeout(() => { last = last.then(keep).catch(() => {}); }, WAIT); }, ctx.signal);
  if (!have || !e.prefs?.recovery && !(await import("./stage").then((m) => m.readPrefs())).recovery) return;
  try {
    const now = store.saved, engine = await e.stage.started;
    const whole = async (j: LocalJson): Promise<Doc> => { const { look, bg } = await engine.unpack(j); return { bg, look: { ...look, colors: look.colors ?? now.look.colors, scales: look.scales ?? now.look.scales, type: look.type ?? now.look.type } }; };
    const d = await whole(have), from = then && then.date === have.date ? await whole(then) : now, back = () => onto(from, d, store.saved), n = changeCount(store.saved, back());
    if (!n || store.dirty.length) return;
    e.say(`Last time you left ${n} unsaved ${n === 1 ? "change" : "changes"}.`, "info", { label: "Bring back", onPress: () => store.set(back()) });
  } catch { /* an old record nobody can read any more: the next change writes over it */ }
}
