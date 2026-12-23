// "ROXTRA settings", "Creator dashboard" and "Layout" in the gear menu, under Roblox's own "Settings". Roblox draws that menu when it opens,
// so each time ours are copies of its Settings item: same classes, hover and focus as the rest.
import type { Feature, Start } from "../../../core";
import { openLayout } from "../../look/public";
import { nextMenuIndex, SETTINGS_TAB } from "../../settings-ui/public";
import { type GearItem, gearOpener } from "../public";

const GEAR = "#navbar-settings button", ACCOUNT = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?my\/account\/*$/i;
const SETTINGS = { all: ["settings.inRoblox", "settings.gearItem"] } as const, CREATOR = { all: ["creator.enabled", "creator.gearItem"] } as const;
// The switches above two of these are looked at in `wanted`: this line is part of every page, so it stays short.
export const feature: Feature = { on: { any: ["settings.gearItem", "creator.gearItem", "layout.editor"] }, pages: "*", when: { hover: "#navbar-settings" } };

type Item = GearItem | "layout";
const ITEMS: [item: Item, label: string, mark: string, href: string][] = [
  ["settings", "ROXTRA settings", "data-rx-gear", SETTINGS_TAB],
  ["creator", "Creator dashboard", "data-rx-gear-creator", "https://www.roblox.com/my/account?roxtra=creator"],
  ["layout", "Layout", "data-rx-gear-layout", ""],
];

export const start: Start = (ctx) => {
  const wanted = (item: Item) => item === "layout" ? ctx.get("layout.editor") : (item === "settings" ? SETTINGS : CREATOR).all.every((id) => ctx.get(id));
  const gear = () => document.querySelector<HTMLElement>(GEAR), isOpen = () => gear()?.getAttribute("data-state") === "open";
  /** Open it right here, without a page load. Only for the user's own press. */
  const inPlace = (item: Item): boolean => {
    if (item === "layout") { openLayout(); return true; }
    const open = ACCOUNT.test(location.pathname) ? gearOpener(item) : undefined;
    return !!open && open() !== false;
  };
  const close = () => ctx.after(0, () => { if (isOpen()) gear()?.click(); }); // the menu stays open otherwise

  function fill(menu: HTMLElement, signal: AbortSignal): HTMLElement[] {
    const box = document.getElementById(gear()?.getAttribute("aria-controls") || "-");
    if (!isOpen() || !box?.contains(menu)) return [];
    const settings = [...menu.querySelectorAll<HTMLAnchorElement>("a[role=menuitem]")].find((a) => ACCOUNT.test(a.pathname) && !a.hash);
    if (!settings) return [];
    const ours: HTMLElement[] = [], names: Item[] = [];
    for (const [item, label, mark, href] of ITEMS) if (wanted(item)) {
      const el = settings.cloneNode(true) as HTMLAnchorElement, texts: Text[] = [];
      for (const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); w.nextNode();) if (w.currentNode.nodeValue?.trim()) texts.push(w.currentNode as Text);
      if (!texts.length) return ours;
      texts.forEach((t, i) => { t.nodeValue = i ? "" : label; });
      for (const a of ["id", "data-state", "data-highlighted", "aria-labelledby"]) el.removeAttribute(a);
      el.href = href || "#"; el.setAttribute(mark, "1");
      ctx.on(el, "click", (e) => {
        const plain = e.isTrusted && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey;
        if ((plain && inPlace(item)) || !href) e.preventDefault(); // else the link loads
        close();
      }, { signal });
      (ours.at(-1) ?? settings).after(el);
      ours.push(el); names.push(item);
    }
    if (ours.length) ctx.on(menu, "keydown", (e) => {
      const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")], cur = items.findIndex((x) => x.contains(document.activeElement));
      const next = nextMenuIndex(items.length, cur, e.key), mine = e.key === " " ? ours.indexOf(items[cur]!) : -1;
      if (next === null && mine < 0) return;
      e.preventDefault(); e.stopPropagation();
      if (next !== null) items[next]!.focus();
      else if (e.isTrusted && inPlace(names[mine]!)) close();
      else items[cur]!.click();
    }, { capture: true, signal });
    return ours;
  }
  ctx.each("[role=menu]", (menu) => {
    const open = new AbortController(); // Roblox makes a new menu each time: nothing may hold on to the old one
    let ours = fill(menu, open.signal);
    const stop = ours.length ? () => {} : ctx.after(60, () => { ours = fill(menu, open.signal); }); // Roblox may mark its button as open a moment later
    return () => { stop(); open.abort(); for (const el of ours) el.remove(); };
  });
};
