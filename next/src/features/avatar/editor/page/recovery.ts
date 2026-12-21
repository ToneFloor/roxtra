// Unsaved work survives a closed tab. The record has the shape 0.8.0 wrote, under the same key.
import { readKeys } from "../../../../core";
import { update } from "../../../../core/store";
import type { Editor } from "./app";
import type { LocalJson } from "./engine";
import { changeCount, same, type Doc } from "./state";

const KEY = "rxav.recovery-outfit", WAIT = 800;
const asRecord = (v: unknown): LocalJson | null => { try { const j = (typeof v === "string" ? JSON.parse(v) : v) as LocalJson | null; return j && typeof j === "object" && typeof j.buffer === "string" ? j : null; } catch { return null; } };
let mine = 0;
/** After a Save: gone, unless the user went on changing things meanwhile. */
export async function cleared(e: Editor, saved: Doc): Promise<void> {
  if (e.store.doc !== saved && !same(e.store.doc, e.store.saved)) return;
  await update([KEY], (have) => { const r = asRecord(have[KEY]); return r && (r.date === mine || !mine) ? { [KEY]: null } : null; }).catch(() => {});
}
export async function offerRecovery(e: Editor): Promise<void> {
  const { store, ctx } = e, have = asRecord((await readKeys([KEY]).catch(() => ({} as Record<string, unknown>)))[KEY]);
  let t = 0, last = Promise.resolve();
  const keep = async () => {
    if (!e.prefs?.recovery || !store.ready) return;
    const d = store.doc;
    if (same(d, store.saved)) return cleared(e, d);
    const engine = await e.stage.started, j = engine.pack(d, "Recovery", e.me);
    j.date = mine = Date.now();
    await update([KEY], () => ({ [KEY]: j }));
  };
  store.on((_, why) => { if (why === "live" || why === "saved") return; clearTimeout(t); t = window.setTimeout(() => { last = last.then(keep).catch(() => {}); }, WAIT); }, ctx.signal);
  if (!have || !e.prefs?.recovery && !(await import("./stage").then((m) => m.readPrefs())).recovery) return;
  if (have.creator && have.creator !== e.me) return; // someone else's, on the same computer: left alone, not shown
  try {
    const d = await (await e.stage.started).unpack(have), whole: Doc = { ...d, look: { ...d.look, colors: d.look.colors ?? store.saved.look.colors, scales: d.look.scales ?? store.saved.look.scales, type: d.look.type ?? store.saved.look.type } }, n = changeCount(store.saved, whole);
    if (!n || store.dirty.length) return;
    e.say(`Last time you left ${n} unsaved ${n === 1 ? "change" : "changes"}.`, "info", { label: "Bring back", onPress: () => store.set(whole) });
  } catch { /* an old record nobody can read any more: the next change writes over it */ }
}
