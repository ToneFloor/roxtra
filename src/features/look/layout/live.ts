// The left menu and the top bar as they are on the page: every row gets its key, so the CSS needs nothing but the saved list.
import { MENU } from "../shapes";
import { numberKeys } from "./order";
import { keyFromHref, type LiveItem } from "./model";

export type Bar = "sidebar" | "topbar";
/** Seen signed in 2026-12-15. The top bar exists twice: for wide and for narrow windows. */
export const LISTS: Readonly<Record<Bar, string>> = { sidebar: `${MENU} nav>ul`, topbar: "#header ul.rbx-navbar" };

/** Roblox's icons on the right: your name, Robux, the gear. ROXTRA's own buttons stand in front of them (nav/button.shared.ts). They are part of the
 *  top bar's saved list; Roblox's icons are not. */
export const ICONS = "#header ul.rbx-navbar-icon-group", OWN = "rx-bar";

/** The name of a row: its first words. Behind them may stand a count ("Messages", "2"). */
const words = (el: Element): string => {
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t = "";
  while (!t && texts.nextNode()) t = (texts.currentNode.nodeValue ?? "").replace(/\s+/g, " ").trim();
  return t.slice(0, 40);
};

/** Roblox repeats links (Plus twice, your profile twice), some with the full address, some without: "/plus", "/plus#2". */
export function rowKeys(ul: Element): { li: Element; key: string | null; pinned: boolean }[] {
  const rows = [...ul.children].filter((c) => c.localName === "li" && !c.hasAttribute("data-rx-custom"));
  const base = rows.map((li) => {
    const href = li.querySelector(":scope>a[href]")?.getAttribute("href");
    return (href && keyFromHref(href)) || (li.id ? `#${li.id}` : words(li) && `text:${words(li).toLowerCase()}`) || null;
  });
  const keys = numberKeys(base);
  // the first row is you: it stays on top and is not in the editor
  return rows.map((li, i) => ({ li, key: keys[i] ?? null, pinned: i === 0 && base[0] === "/users/profile" && ul.matches(LISTS.sidebar) }));
}
export function tagRows(ul: Element): void {
  for (const { li, key, pinned } of rowKeys(ul)) {
    const want = pinned ? "" : key;
    if (want === null) li.removeAttribute("data-rx-key"); else if (li.getAttribute("data-rx-key") !== want) li.setAttribute("data-rx-key", want);
  }
}
export function liveRows(bar: Bar): LiveItem[] {
  const out = new Map<string, LiveItem>();
  for (const ul of document.querySelectorAll(LISTS[bar])) for (const { li, key, pinned } of rowKeys(ul)) if (key && !pinned && !out.has(key)) out.set(key, { key, label: words(li) || "(icon)" });
  if (bar === "topbar") for (const li of document.querySelectorAll(`${ICONS}>.${OWN}`)) { const key = li.getAttribute("data-rx-key"); if (key) out.set(key, { key, label: li.getAttribute("data-rx-name") ?? "" }); }
  return [...out.values()];
}
