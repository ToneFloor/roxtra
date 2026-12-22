// One quiet card with facts, under Roblox's own message.
import { h } from "../../../core";
import { date as day } from "../../../core/format";
import { enter, pageCss } from "../../../ui";
import { ago, type Creator } from "./records";

const CSS = `.rx-facts{box-sizing:border-box;width:100%;max-width:560px;margin:24px auto;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);text-align:left;font:400 14px/20px var(--rx-font)}
.rx-facts h3{margin:0 0 4px;padding:0;font:600 16px/22px var(--rx-font);color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-facts p{margin:0 0 12px;font-size:12px;line-height:16px;color:var(--rx-text-muted);white-space:pre-wrap;overflow-wrap:anywhere}
.rx-facts dl~p{margin:12px 0 0}.rx-facts-in{display:flex;gap:16px;align-items:flex-start}.rx-facts-in~p{margin:12px 0 0}
.rx-facts .rx-thumb{flex:none;width:112px;height:112px;border-radius:var(--rx-r2);object-fit:contain;background:var(--rx-hover)}
.rx-facts dl{flex:1;min-width:0;margin:0;display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 16px}
.rx-facts dt{font-weight:400;color:var(--rx-text-muted)}.rx-facts dd{margin:0;color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-facts a{color:var(--rx-link);text-decoration:underline;text-underline-offset:2px}`;

export type Fact = readonly [string, Node | string | null | undefined | false];
export const link = (href: string, text: string): HTMLElement => h("a", { href, target: "_blank", rel: "noopener" }, text);
export const maker = (c: Creator | null): Node | string | null => (!c ? null : c.id ? link(c.type === "Group" ? `/communities/${c.id}` : `/users/${c.id}/profile`, c.type === "Group" ? c.name : `@${c.name}`) : c.name);
export const date = (s: string | null | undefined): string | null => { const d = day(s); return d ? `${d} (${ago(s, Date.now())})` : null; };

export function factsCard(o: { id: string; name: string; note: string; picture: string | null; facts: readonly Fact[]; more?: readonly (string | null)[] }): HTMLElement {
  pageCss(CSS);
  const el = h("section", { class: "rx-facts", id: o.id, "aria-label": `ROXTRA: ${o.name}` }, h("h3", null, o.name), h("p", null, o.note),
    h("div", { class: "rx-facts-in" }, o.picture ? h("img", { class: "rx-thumb", src: o.picture, alt: "" }) : null, h("dl", null, ...o.facts.flatMap(([k, v]) => (v ? [h("dt", null, k), " ", h("dd", null, v), " "] : [])))),
    ...(o.more ?? []).map((t) => (t ? h("p", null, t) : null)));
  requestAnimationFrame(() => void enter(el));
  return el;
}
