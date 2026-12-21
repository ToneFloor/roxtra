import type { Badge, Card, Child, Disclosure, EmptyState, Skeleton } from "./api";
import { button } from "./button";
import { add, attr, h, uid } from "./dom";
import { real } from "./guard";
import { icon, iDown } from "./icons";
import { collapse } from "./motion/layout";
import { use } from "./style";

const CARD = `
.cd{position:relative;isolation:isolate;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line);transition:translate var(--rx-dur-2) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.cd>.hit{position:absolute;inset:0;z-index:0;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:none;cursor:pointer;opacity:1}
.cd>.hit~*{position:relative;pointer-events:none}.cd>.hit~* :is(button,a,input,label,[tabindex]){pointer-events:auto}
.cd:has(>.hit)::after{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;box-shadow:0 6px 20px rgba(0,0,0,.18);opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease);pointer-events:none}
@media (hover:hover){.cd:has(>.hit:hover){translate:0 -2px}.cd:has(>.hit:hover)::after{opacity:1}}
.cd:has(>.hit:active){scale:.99}`;

export const card: Card = (o) => {
  use(CARD);
  const el = h("article", { class: "cd" });
  if (o.label !== undefined) {
    const b = button({ label: o.label, href: o.href, kind: "quiet", onPress: o.onPress }).el;
    b.className = "hit"; attr(b, "aria-label", o.label); b.replaceChildren(); // the card itself is what you see
    el.append(b);
  }
  add(el, o.body);
  return el;
};

export const disclosure: Disclosure = (o) => {
  use(`.ds>button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:0;border:0;background:none;color:var(--rx-text-strong);font-weight:600;text-align:start;cursor:pointer}
.ds>button>.ic{color:var(--rx-text-muted);transition:rotate var(--rx-dur-3) var(--rx-ease)}.ds>button[aria-expanded=true]>.ic{rotate:180deg}
.ds>div>div{padding-bottom:16px}`);
  let open = o.open ?? false, drawn = false;
  const inner = h("div"), box = h("div", { id: uid(), hidden: !open }, inner), head = h("button", { type: "button", "aria-controls": box.id }, h("span", null, o.label), icon(iDown));
  const draw = () => { attr(head, "aria-expanded", String(open)); if (open && !drawn) { drawn = true; add(inner, typeof o.body === "function" ? (o.body as () => Child)() : o.body); } };
  const set = (on: boolean) => { if (on === open) return; open = on; draw(); void collapse(box, open); };
  head.addEventListener("click", (e) => { if (!real(e)) return; set(!open); o.onToggle?.(open); });
  draw();
  return { el: h("div", { class: "ds" }, head, box), set(p) { if (p.open !== undefined) set(p.open); } };
};

export const skeleton: Skeleton = (shape, o = {}) => {
  // still blocks, not a shimmer: they fade in a moment late, so a fast answer never flashes them
  use(`.sk{display:grid;gap:8px;animation:rx-fade var(--rx-dur-2) var(--rx-dur-1) backwards}.sk>i{display:block;height:14px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}.sk.box>i{border-radius:var(--rx-r3)}.sk.circle>i{border-radius:50%}`);
  const n = o.count ?? 1, el = h("div", { class: `sk ${shape}`, "aria-hidden": "true" });
  for (let i = 0; i < n; i++) {
    const b = h("i"), w = o.width ?? (shape === "circle" ? 40 : shape === "text" && n > 1 && i === n - 1 ? "60%" : "100%");
    b.style.width = typeof w === "number" ? `${w}px` : w;
    const tall = o.height ?? (shape === "circle" ? (typeof w === "number" ? w : 40) : shape === "box" ? 96 : 0);
    if (tall) b.style.height = `${tall}px`;
    el.append(b);
  }
  return el;
};

export const emptyState: EmptyState = (o) => {
  use(`.em{display:grid;justify-items:center;gap:4px;padding:40px 16px;text-align:center}.em>.ic{margin-bottom:8px;color:var(--rx-text-muted)}.em>p{max-width:44ch;color:var(--rx-text-muted)}.em>.btn{margin-top:12px}`);
  return h("div", { class: "em" }, o.icon ? icon(o.icon, 32) : null, h("h3", null, o.title), o.text ? h("p", null, o.text) : null, o.action);
};

export const badge: Badge = (text, o = {}) => {
  use(`.bg{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font-size:12px;line-height:1;font-weight:600;white-space:nowrap;vertical-align:middle}
.bg.good{color:var(--rx-pos);background:var(--rx-pos-soft)}.bg.warn{color:var(--rx-warn);background:var(--rx-warn-soft)}.bg.bad{color:var(--rx-neg);background:var(--rx-neg-soft)}
.bg>.dot{width:6px;height:6px;border-radius:50%;background:currentColor}`);
  return h("span", { class: `bg ${o.tone ?? "neutral"}` }, o.dot ? h("span", { class: "dot" }) : null, o.icon ? icon(o.icon, 14) : null, text);
};
