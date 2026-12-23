import type { Feature, Start } from "../../../core";
import { saveSettings } from "../../../core/settings/save";
import { MENU_BTN, menuShown, ownsMenuButton, sidebarCss, type BarOpts } from "./sidebar";

export const feature: Feature = { on: { any: ["bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarPinned"] }, pages: "*", when: "now" };

export const start: Start = (ctx) => {
  const put = ctx.style("");
  let closed: boolean | null = null, presses = 0; // pressed, but not stored yet
  const opts = (): BarOpts => ({ tiny: ctx.get("bar.sidebarTiny"), toggle: ctx.get("bar.sidebarToggle"), hidden: closed ?? ctx.get("bar.sidebarHidden"), pinned: ctx.get("bar.sidebarPinned") });
  const buttons = new Set<Element>();
  const say = (b: Element) => {
    const o = opts(), shown = o.toggle ? menuShown(o, innerWidth) : null;
    if (shown === null) b.removeAttribute("aria-expanded"); else b.setAttribute("aria-expanded", String(shown));
  };
  const draw = () => { put(sidebarCss(opts())); buttons.forEach(say); name(); };

  ctx.each(MENU_BTN, (b) => { buttons.add(b); say(b); return () => { buttons.delete(b); b.removeAttribute("aria-expanded"); }; });
  ctx.on(window, "resize", () => buttons.forEach(say), { passive: true });
  // in the capture phase, before Roblox's own listener: its drawer must not flip too, or it pops open once the window gets narrow
  ctx.on(document, "click", (e) => {
    const o = opts();
    if (!e.isTrusted || !ownsMenuButton(o, innerWidth) || !(e.target as Element | null)?.closest?.(MENU_BTN)) return;
    e.stopPropagation(); e.preventDefault();
    closed = !o.hidden; draw();
    const mine = ++presses;
    saveSettings({ "bar.sidebarHidden": closed }).catch((x: unknown) => import("../../../ui").then((m) => m.oops(x))).finally(() => { if (mine === presses) { closed = null; draw(); } }); // not saved: back to what is stored
  }, { capture: true });

  // Tiny: the names are gone, so each link says its name when pointed at (and to a screen reader)
  const links = new Set<HTMLElement>(), mine = new WeakSet<Element>();
  function name(): void {
    const tiny = ctx.get("bar.sidebarTiny");
    for (const a of links) {
      if (!tiny) { if (mine.delete(a)) a.removeAttribute("title"); continue; }
      const text = ((a.querySelector(":scope>span:nth-of-type(2),:scope>div span>span") ?? a).textContent ?? "").replace(/\s+/g, " ").trim();
      if (text && (!a.title || mine.has(a))) { a.title = text; mine.add(a); }
    }
  }
  ctx.each("#left-navigation-container nav>ul>li>:is(a,button)", (a) => { links.add(a); name(); return () => { links.delete(a); if (mine.delete(a)) a.removeAttribute("title"); }; });
  ctx.watch(["bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden", "bar.sidebarPinned"], draw);
  draw();
};
