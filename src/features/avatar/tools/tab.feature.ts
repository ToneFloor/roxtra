// The ROXTRA tab in Roblox's own tab row on /my/avatar. The tab is a copy of Roblox's, so it looks like one; the panel behind it loads when the
// pointer or the focus comes near, and opens in the page under the row. No tab row after 20 seconds: a plain button above the items.
import { h, report, type Ctx, type Feature, type Start } from "../../../core";
import { button, mount, oops, real } from "../../../ui";
import { collapse } from "../../../ui/flow.shared";
import { studio } from "../classic/page.shared";

const ROW = "#horizontal-tabs ul, ul#horizontal-tabs, .rbx-tabs-horizontal ul, .rbx-tabs-horizontal [role=tablist]";
export const feature: Feature = { on: "avatar.tools", pages: ["avatar"], when: { near: `${ROW}, #avatar-react-container` } };

const CSS = `.rx-studio-tab{cursor:pointer;user-select:none}
.rx-studio-tab[data-rx-on]{box-shadow:inset 0 -2px 0 var(--rx-emph)}.rx-studio-tab[data-rx-on] *{color:var(--rx-text-strong)}
[data-rx=studio-tab]::before{content:"";display:inline-block;flex:none;width:6px;height:6px;margin-right:6px;border-radius:50%;background:var(--rx-brand);vertical-align:middle}
.rx-studio-tab :focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}`;

/** One of Roblox's tabs without what makes it that tab. */
function copyTab(model: Element | null): HTMLElement {
  if (!model) return h("li", null, h("a", null, "ROXTRA"));
  const li = model.cloneNode(true) as HTMLElement;
  li.querySelectorAll("ul, .dropdown-menu, [role=menu], img, svg, [class*=icon], [class*=notification], [class*=badge]").forEach((n) => n.remove());
  for (const el of [li, ...li.querySelectorAll<HTMLElement>("*")]) {
    for (const { name } of [...el.attributes]) if (/^(id|href|role|tabindex|on.*|data-.*|aria-.*)$/.test(name)) el.removeAttribute(name);
    el.classList.remove("active", "selected", "is-active", "open");
  }
  const text = [...li.querySelectorAll<HTMLElement>("*")].reverse().find((e) => !e.children.length && e.textContent?.trim()) ?? li;
  text.textContent = "ROXTRA";
  return li;
}

export const start: Start = async (ctx) => {
  ctx.style(CSS);
  const load = () => import("./panel");
  let host: HTMLElement | null = null, life: AbortController | null = null, mark = (_on: boolean) => {}, under: () => Element | null = () => null;
  const close = () => {
    const box = host;
    life?.abort(); mark(false); host = life = null;
    if (box) void collapse(box, false).then(() => box.remove());
  };
  const open = async () => {
    if (host) { close(); return; }
    const at = under();
    if (!at) { oops(new Error("no tab row")); return; }
    const mine = life = new AbortController(), box = host = h("div", { id: "rx-av", role: "region", "aria-label": "ROXTRA avatar tools", hidden: true });
    mark(true);
    at.insertAdjacentElement("afterend", box);
    const inner: Ctx = Object.create(ctx, { signal: { value: AbortSignal.any([ctx.signal, mine.signal]) }, undo: { value: (run: () => void) => mine.signal.addEventListener("abort", run, { once: true }) } }) as Ctx;
    try { (await load()).openPanel(inner, box, close); if (!mine.signal.aborted) void collapse(box, true); } catch (e) { report("avatar tools", e); if (host !== box) return; close(); void import("../../../ui/toast.shared").then((m) => m.toast({ text: "Couldn't open this. Try again.", kind: "bad" })); }
  };
  studio.show = () => { void (host ? Promise.resolve() : open()).then(() => host?.scrollIntoView({ block: "nearest" })); };
  ctx.undo(() => { studio.show = null; life?.abort(); host?.remove(); });

  await ctx.find(`${ROW},ul.item-cards-stackable`, 120_000); // Roblox's editor is drawn. A busy computer needs half a minute for it
  const row = await ctx.find(ROW, 5000);
  if (ctx.signal.aborted) return;
  if (!row) { // Roblox changed the page: a button above the items
    const bar = h("div", { "data-rx": "studio-bar" }), root = mount(bar, { signal: ctx.signal, closed: true }), b = button({ label: "ROXTRA avatar tools", onPress: () => { void open(); } });
    root.box.append(b.el); mark = (on) => b.set({ pressed: on }); under = () => bar;
    ctx.place(bar, { at: () => document.querySelector("ul.item-cards-stackable") ?? document.querySelector("#content, main"), where: "before" });
    return;
  }
  const tab = copyTab(row.querySelector(":scope > li")), target = tab.querySelector<HTMLElement>("a, button, span") ?? tab;
  tab.classList.add("rx-studio-tab");
  target.dataset["rx"] = "studio-tab"; target.setAttribute("role", "button"); target.tabIndex = 0; target.setAttribute("aria-controls", "rx-av");
  mark = (on) => { tab.toggleAttribute("data-rx-on", on); target.setAttribute("aria-expanded", String(on)); };
  mark(false);
  under = () => { const r = document.querySelector(ROW); return r?.closest(".avatar-tabs-scroller, .rbx-tabs-horizontal, #horizontal-tabs") ?? r; };
  ctx.place(tab, { at: () => document.querySelector(ROW), where: "last" });
  const warm = () => { void load().catch(() => {}); };
  ctx.on(tab, "pointerenter", warm, { once: true }); ctx.on(tab, "focusin", warm, { once: true });
  ctx.on(tab, "click", (e) => { e.preventDefault(); e.stopPropagation(); if (real(e)) void open(); });
  ctx.on(tab, "keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (real(e)) void open(); } });
  // one of Roblox's tabs was pressed: show that one
  ctx.on(document, "click", (e) => { const t = e.target as Element | null; if (host && t?.closest?.(ROW) && !tab.contains(t)) close(); }, { capture: true, passive: true });
  ctx.on(document, "keydown", (e) => { if (e.key === "Escape" && host?.contains(document.activeElement) && !e.defaultPrevented) { close(); target.focus(); } });
};
