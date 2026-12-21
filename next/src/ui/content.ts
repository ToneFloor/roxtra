import type { Avatar, Badge, Card, Child, Disclosure, EmptyState, Skeleton } from "./api";
import { button } from "./button";
import { add, attr, h, uid } from "./dom";
import { real } from "./guard";
import { icon, iDown } from "./icons";
import { collapse } from "./motion/layout";
import { use } from "./style";

const CARD = `
.k-cd{position:relative;isolation:isolate;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line);transition:translate var(--rx-dur-2) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.k-cd>.k-hit{position:absolute;inset:0;z-index:0;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:none;cursor:pointer;opacity:1}
.k-cd>.k-hit~*{position:relative;pointer-events:none}.k-cd>.k-hit~* :is(button,a,input,label,[tabindex]){pointer-events:auto}
.k-cd:has(>.k-hit)::after{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;box-shadow:0 6px 20px rgba(0,0,0,.18);opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease);pointer-events:none}
@media (hover:hover){.k-cd:has(>.k-hit:hover){translate:0 -2px}.k-cd:has(>.k-hit:hover)::after{opacity:1}}
.k-cd:has(>.k-hit:active){scale:.99}`;

export const card: Card = (o) => {
  use(CARD);
  const el = h("article", { class: "k-cd" });
  if (o.label !== undefined) {
    const b = button({ label: o.label, href: o.href, kind: "quiet", onPress: o.onPress }).el;
    b.className = "k-hit"; attr(b, "aria-label", o.label); b.replaceChildren(); // the card itself is what you see
    el.append(b);
  }
  add(el, o.body);
  return el;
};

export const disclosure: Disclosure = (o) => {
  use(`.k-ds>button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:0;border:0;background:none;color:var(--rx-text-strong);font-weight:600;text-align:start;cursor:pointer}
.k-ds>button>.k-ic{color:var(--rx-text-muted);transition:rotate var(--rx-dur-3) var(--rx-ease)}.k-ds>button[aria-expanded=true]>.k-ic{rotate:180deg}
.k-ds>div>div{padding-bottom:16px}`);
  let open = o.open ?? false, drawn = false;
  const inner = h("div"), box = h("div", { id: uid(), hidden: !open }, inner), head = h("button", { type: "button", "aria-controls": box.id }, h("span", null, o.label), icon(iDown));
  const draw = () => { attr(head, "aria-expanded", String(open)); if (open && !drawn) { drawn = true; add(inner, typeof o.body === "function" ? (o.body as () => Child)() : o.body); } };
  const set = (on: boolean) => { if (on === open) return; open = on; draw(); void collapse(box, open); };
  head.addEventListener("click", (e) => { if (!real(e)) return; set(!open); o.onToggle?.(open); });
  draw();
  return { el: h("div", { class: "k-ds" }, head, box), set(p) { if (p.open !== undefined) set(p.open); } };
};

export const skeleton: Skeleton = (shape, o = {}) => {
  // still blocks, not a shimmer: they fade in a moment late, so a fast answer never flashes them
  use(`.k-sk{display:grid;gap:8px;animation:rx-fade var(--rx-dur-2) var(--rx-dur-1) backwards}.k-sk>i{display:block;height:14px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}.k-sk.k-box>i{border-radius:var(--rx-r3)}.k-sk.k-circle>i{border-radius:50%}`);
  const n = o.count ?? 1, el = h("div", { class: `k-sk k-${shape}`, "aria-hidden": "true" });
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
  use(`.k-em{display:grid;justify-items:center;gap:4px;padding:40px 16px;text-align:center}.k-em>.k-ic{margin-bottom:8px;color:var(--rx-text-muted)}.k-em>p{max-width:44ch;color:var(--rx-text-muted)}.k-em>.k-btn{margin-top:12px}`);
  return h("div", { class: "k-em" }, o.icon ? icon(o.icon, 32) : null, h("h3", null, o.title), o.text ? h("p", null, o.text) : null, o.action);
};

export const badge: Badge = (text, o = {}) => {
  use(`.k-bg{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font-size:12px;line-height:1;font-weight:600;white-space:nowrap;vertical-align:middle}
.k-bg.k-good{color:var(--rx-pos);background:var(--rx-pos-soft)}.k-bg.k-warn{color:var(--rx-warn);background:var(--rx-warn-soft)}.k-bg.k-bad{color:var(--rx-neg);background:var(--rx-neg-soft)}
.k-bg.k-own{color:var(--rx-text-strong);background:color-mix(in srgb,var(--c) 18%,var(--rx-surface-1))}.k-bg.k-own>.k-dot{background:var(--c)}
.k-bg>.k-dot{width:6px;height:6px;border-radius:50%;background:currentColor}`);
  const el = h("span", { class: `k-bg k-${o.color ? "own" : o.tone ?? "neutral"}` }, o.dot || o.color ? h("span", { class: "k-dot" }) : null, o.icon ? icon(o.icon, 14) : null, text);
  if (o.color) el.style.setProperty("--c", o.color);
  return el;
};

export const avatar: Avatar = (o) => {
  use(`.k-av{position:relative;display:inline-grid;place-items:center;flex:none;border-radius:50%;overflow:hidden;background:var(--rx-surface-3);color:var(--rx-text-muted);font-weight:600}.k-av>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease)}.k-av>img[data-in]{opacity:1}`);
  const size = o.size ?? 40, el = h("span", { class: "k-av", "aria-hidden": "true", style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px` }, [...o.name.trim()][0]?.toUpperCase() ?? "?");
  if (o.src) {
    const img = h("img", { alt: "", decoding: "async", loading: "lazy", referrerpolicy: "no-referrer" });
    img.onload = () => attr(img, "data-in", true);
    img.onerror = () => img.remove();
    img.src = o.src;
    el.append(img);
  }
  return el;
};
