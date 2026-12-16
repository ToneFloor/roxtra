// Small DOM pieces shared by the profile chips (content/usertags.ts) and the friend tools panel (content/friends.ts).
import { h, closeAnimated } from "./dom";
import { addCategory, categoriesOf, toggleAssign, type CategoryState, type Tag } from "./usertags";
import { newCatId } from "./usertagsApi";

export const TAG_CSS = `
.rx-utags{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:4px}
.rx-utag{--tg:#888;display:inline-flex;align-items:center;gap:3px;font:600 12px/1 var(--rx-font);padding:0 9px;border-radius:99px;background:color-mix(in srgb,var(--tg) 16%,transparent);color:color-mix(in srgb,var(--tg) 62%,var(--rx-text-strong,#fff))!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tg) 40%,transparent);white-space:nowrap;cursor:default;text-decoration:none}
.rx-utag.rx-utag-btn{cursor:pointer;background:transparent!important;color:var(--rx-text)!important;border:1px dashed var(--rx-line)}
.rx-utag-menu{position:absolute;z-index:10000;min-width:200px;max-width:260px;padding:8px;border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:13px var(--rx-font)}
.rx-utag-menu label{display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer}
.rx-utag-menu .rx-dot{width:10px;height:10px;border-radius:50%;flex:none}
.rx-utag-menu .rx-new{display:flex;gap:4px;margin-top:6px;border-top:1px solid var(--rx-line);padding-top:6px}
.rx-utag-menu input[type=text]{flex:1;min-width:0;font:inherit;padding:3px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
.rx-utag-menu input[type=color]{width:28px;height:26px;padding:0;border:0;background:none}
.rx-utag-menu button{font:inherit;cursor:pointer;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;padding:2px 8px}
.rx-utag-menu .rx-none{opacity:.7;padding:2px 0}
`;

export function chip(t: Pick<Tag, "key" | "label" | "color" | "tooltip">): HTMLElement {
  return h("span", { class: "rx-utag", "data-tag": t.key, title: t.tooltip, style: `--tg:${/^#[0-9a-f]{3,8}$/i.test(t.color) ? t.color : "#888888"}` }, t.label);
}

/** A little popover: tick the categories this user belongs to, or make a new one. `onChange` gets the new state (the caller saves it). */
export function categoryMenu(anchor: HTMLElement, userId: number, get: () => CategoryState, onChange: (s: CategoryState) => void): void {
  document.querySelector(".rx-utag-menu")?.remove();
  const menu = h("div", { class: "rx-utag-menu" });
  const render = () => {
    const s = get();
    const have = new Set(categoriesOf(s, userId).map((c) => c.id));
    const name = h("input", { type: "text", placeholder: "New category", maxlength: 24 });
    const color = h("input", { type: "color", value: "#59606b", title: "Colour" });
    const add = () => {
      const r = addCategory(get(), name.value, color.value, newCatId());
      if (!r.id) { name.style.outline = "1px solid var(--rx-neg)"; return; }
      onChange(toggleAssign(r.state, userId, r.id)); render();
    };
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    menu.replaceChildren(
      ...(s.defs.length ? s.defs.map((d) => h("label", null,
        h("input", { type: "checkbox", "data-cat": d.id, checked: have.has(d.id), onchange: () => { onChange(toggleAssign(get(), userId, d.id)); } }),
        h("span", { class: "rx-dot", style: { background: d.color } }), d.name)) : [h("div", { class: "rx-none" }, "No categories yet.")]),
      h("div", { class: "rx-new" }, name, color, h("button", { class: "rx-add", onclick: add }, "Add")));
  };
  render();
  const r = anchor.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 270))}px`;
  menu.style.top = `${window.scrollY + r.bottom + 4}px`;
  document.body.append(menu);
  const off = (e: Event) => { if (!menu.contains(e.target as Node) && e.target !== anchor) { closeAnimated(menu, { remove: true }); document.removeEventListener("mousedown", off, true); } };
  document.addEventListener("mousedown", off, true);
}
