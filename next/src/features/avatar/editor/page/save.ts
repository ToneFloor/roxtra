// The Save button.
import { h } from "../../../../core";
import { confirm } from "../../../../ui/window.shared";
import type { Editor } from "./app";
import { cleared } from "./recovery";
import { save } from "./saved";
import { COVERED, sawIt } from "./visible";

/** The app reads nothing by itself while this runs. The user can go on: what they change meanwhile stays a change. */
export async function pressSave(e: Editor, bar: HTMLElement): Promise<void> {
  if (!await sawIt(bar)) return e.say(COVERED, "bad");
  const { store } = e, mine = store.doc;
  let r = await save(e.ctx, e.me, store.saved, mine, store.tried);
  for (let i = 0; r.state === "clash" && i < 3; i++) {
    if (!await confirm({ title: "Your avatar changed somewhere else", confirm: "Use mine", cancel: "Don't save",
      body: h("div", null, h("p", null, "These were changed here and somewhere else too:"), h("ul", null, r.what.map((w) => h("li", null, w))), h("p", null, "\"Use mine\" saves your version of them. Nothing has been sent yet.")) })) return;
    r = await save(e.ctx, e.me, r.now, r.want);
  }
  if (r.state === "clash") return e.say("Your avatar keeps changing somewhere else. Nothing was sent. Try again in a moment.", "bad");
  if (r.state === "refused" || r.state === "unknown") {
    if (r.now) store.follow(r.now, r.state === "unknown" ? mine : undefined);
    return e.say(r.why, "bad");
  }
  store.took(r.doc, mine);
  e.host({ rxEditor: "saved" });
  void cleared(e);
  if (r.state === "nothing") return e.say("Roblox already has this avatar.", "good");
  e.say(r.differs.length ? `Saved, but Roblox changed ${r.differs.join(" and ")}. The editor shows what Roblox has now.` : "Your avatar is saved.", r.differs.length ? "info" : "good");
}
