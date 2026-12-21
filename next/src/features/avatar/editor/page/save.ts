// The Save button.
import { h } from "../../../../core";
import { confirm } from "../../../../ui/window.shared";
import type { Editor } from "./app";
import { cleared } from "./recovery";
import { save } from "./saved";
import { mineFirst, rebase, same, type Doc } from "./state";
import { COVERED, sawIt } from "./visible";

export async function pressSave(e: Editor, bar: HTMLElement): Promise<void> {
  if (!await sawIt(bar)) return e.say(COVERED, "bad");
  const { store } = e, base = store.saved, mine = store.doc;
  let want: Doc = mine, r = await save(e.ctx, e.me, base, mine);
  for (let i = 0; r.state === "clash" && i < 3; i++) {
    const now = r.now, yes = await confirm({ title: "Your avatar changed somewhere else", confirm: "Use mine", cancel: "Don't save",
      body: h("div", null, h("p", null, "These were changed here and somewhere else too:"), h("ul", null, r.what.map((w) => h("li", null, w))), h("p", null, "\"Use mine\" saves your version of them. Nothing has been sent yet.")) });
    if (!yes) return;
    want = mineFirst(mine, rebase(base, mine, now).doc);
    r = await save(e.ctx, e.me, now, want);
  }
  if (r.state === "clash") return e.say("Your avatar keeps changing somewhere else. Nothing was sent. Try again in a moment.", "bad");
  if (r.state === "refused") { if (r.now) keepUp(r.now); return e.say(r.why, "bad"); }
  if (r.state === "unknown") { if (r.now) store.markSaved(r.now); return e.say(r.why, "bad"); }
  store.markSaved(r.doc);
  if (store.doc === mine && !same(mine, r.doc)) store.set(r.doc); // a change from somewhere else came along
  e.host({ rxEditor: "saved" });
  void cleared(e, mine);
  if (r.state === "nothing") return e.say("Roblox already has this avatar.", "good");
  e.say(r.differs.length ? `Saved, but Roblox changed ${r.differs.join(" and ")}. The editor shows what Roblox has now.` : "Your avatar is saved.", r.differs.length ? "info" : "good");
  /** Nothing went through. If Roblox now has something else, count changes from there, but only when the user's own are still in it. */
  function keepUp(now: Doc): void { const m = rebase(base, store.doc, now); if (!m.clash.length && !same(base, now)) { store.markSaved(now); store.set(m.doc); } }
}
