// The editor's own switches, the way back to Roblox's editor, and where this editor comes from.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { toggle } from "../../../../../ui/forms.shared";
import type { Editor, Screen } from "../app";
import { settled } from "../net";
import { keepNow } from "../recovery";
import { readPrefs, type Prefs } from "../stage";

const ROWS: readonly [keyof Prefs, string, string][] = [
  ["effects", "High graphics", "Softer shadows and glow. Counts from the next time the editor opens. It needs a good graphics card."],
  ["exact", "Better layered clothing", "Clothes follow the body more closely. Slower to load."],
  ["muted", "Mute hat and item sounds", ""],
  ["counter", "Always show how many items you wear", "Accessories, layered clothing and makeup, with Roblox's limits."],
  ["recovery", "Keep unsaved changes", "If you leave without saving, the editor offers them the next time."],
];
export const screen: Screen = (e, ctx) => {
  const rows = ROWS.map(([k, label, about]) => { const t = toggle({ label, checked: e.prefs?.[k] ?? false, onChange: async (v) => { await e.setPref(k, v); if (k === "muted" || k === "exact") /* 3D can still be on its way */ e.stage.started.then((g) => g.options({ [k]: v }), () => {}); } }); return { k, t, el: h("div", { style: { display: "grid" } }, t.el, about ? h("p", { class: "small muted" }, about) : null) }; });
  void readPrefs().then((p) => { if (!ctx.signal.aborted) for (const r of rows) r.t.set({ checked: p[r.k] }); });
  const back = button({ label: "Use Roblox's editor", onPress: () => { back.set({ busy: true }); void leave(e).finally(() => back.set({ busy: false })); } });
  return h("div", { class: "form" }, ...rows.map((r) => r.el),
    h("section", null, h("h3", null, "Roblox's editor"), h("p", { class: "muted" }, "Shows Roblox's own editor on this page. You can come back any time."), h("div", { class: "actions" }, back.el)),
    h("p", { class: "small muted" }, "The 3D view uses three.js (MIT) and Google's Draco (Apache 2.0). ", h("a", { href: "/licences.txt", target: "_blank", rel: "noreferrer" }, "Their licences")));
};
export async function leave(e: Editor): Promise<void> {
  if (e.store.dirty.length) {
    const { confirm } = await import("../../../../../ui/window.shared");
    if (!await confirm({ title: "Leave without saving?", confirm: "Leave", body: h("p", null, e.prefs?.recovery ? "Your changes are not saved at Roblox. This editor offers them again the next time." : "Your changes are not saved and will be gone.") })) return;
  }
  try { await keepNow(); } catch { return e.say("Your unsaved changes couldn't be kept on this computer, so you are still here. Save them first.", "bad"); }
  // a change on its way is waited for: closing now would give up our turn too early, and Roblox's editor would show the avatar from before it
  if (await settled()) e.host({ rxEditor: "saved" });
  e.host({ rxEditor: "roblox" });
}
