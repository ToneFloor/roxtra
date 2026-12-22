// The line above Roblox's editor after ours closed.
import { h, type Ctx } from "../../../core";
import { button, mount } from "../../../ui";

let last: (() => Promise<void>) | null = null;
export function note(ctx: Ctx, at: () => Element | null, text: string, again: (() => void) | null): void {
  void last?.();
  const host = h("div", { "data-rx": "avapp-note" }), { box } = mount(host, { signal: ctx.signal, closed: true, css: ".n{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s3);margin:var(--rx-s2) 0;padding:var(--rx-s2) var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2)}.n span{flex:1}" });
  const b = again && button({ label: "Open the ROXTRA editor", size: "s", onPress: () => { void take(); last = null; again(); } });
  if (b) b.el.dataset["rx"] = "avapp-reopen";
  box.append(h("div", { class: "n", role: "status" }, h("span", null, text), b?.el));
  const take = last = ctx.place(host, { at, where: "before" });
}
