// Small pieces the parts of the card share.
import { h } from "../../core";
import { button, type Child, type Handle, type ButtonState } from "../../ui";
import { skeleton } from "../../ui/flow.shared";

/** ".fact .v", not ".fact>.v": the kit's swap puts a late answer in a box of its own. */
export const CSS = `
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(184px,1fr));gap:16px 24px}
.fact{min-width:0}.fact .small{color:var(--rx-text-muted)}.fact .v{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:24px;font-size:16px;line-height:24px;font-weight:600;color:var(--rx-text-strong)}
.pos{color:var(--rx-pos)}.warn{color:var(--rx-warn)}
.links{display:flex;flex-wrap:wrap;gap:8px;padding-top:4px}.links a{max-width:100%}
.split{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:start}.split>.k-btn{margin-top:8px}`;

/** Label, value, and a line that explains. */
export function fact(label: string, value: Child, note: Child = null, tip?: string): HTMLElement {
  return h("div", { class: "fact", title: tip }, h("div", { class: "small" }, label), h("div", { class: "v num" }, value as never), h("div", { class: "small", role: "status" }, note as never));
}
export const factWaiting = (label: string): HTMLElement => fact(label, skeleton("text", { width: 96 }), skeleton("text", { width: 130 }));

/** Says "Copied" or "Couldn't copy" for a moment. */
export function copyButton(label: string, text: () => string, o: { title: string; failed?: string } ): Handle<ButtonState> {
  let timer = 0;
  const b = button({ label, size: "s", onPress: async () => {
    const ok = await navigator.clipboard.writeText(text()).then(() => true, () => false);
    b.set({ label: ok ? "Copied" : o.failed ?? "Couldn't copy" });
    clearTimeout(timer); timer = window.setTimeout(() => b.set({ label }), 1600);
  } });
  b.el.title = o.title;
  return b;
}
