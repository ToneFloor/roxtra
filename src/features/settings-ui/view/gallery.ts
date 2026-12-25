// Where the page starts: the best of ROXTRA, each with its clip, one sentence and its switch. A clip plays while you point at it.
import type { Opt, Values } from "../model";
import { HIGHLIGHTS } from "../sections";
import { h, isStill } from "./kit";
import { control, type RowEnv } from "./row";
import { film } from "./stage";

export function makeGallery(box: HTMLElement, map: ReadonlyMap<string, Opt>, env: Pick<RowEnv, "set" | "done" | "inRoblox"> & { values(): Values; jump(id: string): void }): { sync(): void } {
  const all = HIGHLIGHTS.flatMap((id) => {
    const o = map.get(id);
    if (!o) return [];
    const c = control(o, env), go = () => env.jump(id), f = o.clip ? film(id, `See ${o.title} in the list`, false, go) : null;
    const el = h("article", { class: "hl", "data-id": id }, f?.el, h("div", { class: "hl-top" }, h("h2", null, h("button", { type: "button", onclick: go }, o.title)), c.el), h("p", null, o.short));
    if (f) { el.addEventListener("pointerenter", () => { if (!isStill()) f.play(); }); el.addEventListener("pointerleave", f.stop); }
    return [{ id, el, draw: () => c.draw(env.values()[id] ?? o.default) }];
  });
  const sync = () => { for (const x of all) x.draw(); };
  box.replaceChildren(...all.map((x) => x.el));
  sync();
  return { sync };
}
