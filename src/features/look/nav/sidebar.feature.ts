// The left menu: small, pinned, or opened and closed with Roblox's own menu button.
import type { Feature, Start } from "../../../core";
import { saveSettings } from "../../../core/settings/save";
import { MENU } from "../shapes";
import { LARGE, MENU_BTN, menuShown, ownsMenuButton, sidebarCss, type BarOpts } from "./sidebar";

export const feature: Feature = { on: { any: ["bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarPinned"] }, pages: "*", when: "now" };

const CLOSED = "bar.sidebarHidden", OPEN = "aria-expanded";
/** ms. A saved setting is here long before that; if not, it was changed elsewhere meanwhile, and what is stored counts. */
const ARRIVES = 1000;

const tidy = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** A row's name without its count. The second is your own row: the display name, not the @name under it. */
const nameOf = (row: Element) => tidy(row.querySelector(":scope>span:nth-of-type(2)") ?? row.querySelector(":scope>div span>span") ?? row);

export const start: Start = (ctx) => {
  /** What the last press asked for, until the setting says it too. */
  let pressed: boolean | null = null, presses = 0, saving = false;
  const wide = matchMedia(`(min-width:${LARGE}px)`), width = () => wide.matches ? LARGE : LARGE - 1; // the same answer as the CSS, also when the page is zoomed
  const now = (): BarOpts => ({ tiny: ctx.get("bar.sidebarTiny"), toggle: ctx.get("bar.sidebarToggle"), hidden: pressed ?? ctx.get(CLOSED), pinned: ctx.get("bar.sidebarPinned") });
  const css = ctx.style(sidebarCss(now()));

  // ── the menu button says whether the menu is open ──
  const buttons = new Map<Element, { was: string | null; ours: string | null }>();
  const put = (b: Element, v: string | null) => { if (v === null) b.removeAttribute(OPEN); else if (b.getAttribute(OPEN) !== v) b.setAttribute(OPEN, v); };
  const say = (b: Element, want: string | null) => {
    const s = buttons.get(b)!, has = b.getAttribute(OPEN);
    if (has !== s.ours) s.was = has; // Roblox's own word
    if (want !== null) put(b, want); else if (s.ours !== null) { put(b, s.was); s.was = null; }
    s.ours = want;
  };
  const sayAll = () => { const o = now(), shown = o.toggle ? menuShown(o, width()) : null; for (const b of buttons.keys()) say(b, shown === null ? null : String(shown)); };
  ctx.each(MENU_BTN, (b) => { buttons.set(b, { was: null, ours: null }); sayAll(); return () => { say(b, null); buttons.delete(b); }; });
  ctx.on(wide, "change", sayAll);

  // ── names in the small menu ──
  const titles = new WeakMap<Element, string>(), menus = new Set<Element>();
  const name = (menu: Element, tiny: boolean) => {
    for (const row of menu.querySelectorAll(":scope>li>:is(a,button)")) {
      const has = row.getAttribute("title"), ours = titles.get(row);
      if (has !== null && has !== ours) { titles.delete(row); continue; } // somebody else's
      const want = tiny ? nameOf(row) : "";
      if (want) { if (want !== has) row.setAttribute("title", want); titles.set(row, want); } else { if (has !== null) row.removeAttribute("title"); titles.delete(row); }
    }
  };
  ctx.each(`${MENU} nav>ul`, (menu) => {
    menus.add(menu); name(menu, now().tiny);
    const o = new MutationObserver(() => { if (now().tiny) name(menu, true); }); // only this list: a name can come after its row
    o.observe(menu, { childList: true, subtree: true, characterData: true });
    return () => { o.disconnect(); menus.delete(menu); name(menu, false); };
  });

  const draw = () => { if (ctx.signal.aborted) return; const o = now(); css(sidebarCss(o)); sayAll(); for (const m of menus) name(m, o.tiny); };
  const arrived = () => { if (!saving && pressed === ctx.get(CLOSED)) pressed = null; };
  ctx.watch(["bar.sidebarTiny", "bar.sidebarToggle", CLOSED, "bar.sidebarPinned"], () => { arrived(); draw(); });

  // ── a press ──
  /** One save at a time, and only the last press counts: an answer to an earlier one says nothing. */
  const store = async () => {
    saving = true;
    let mine: number, error: unknown;
    do { mine = presses; error = null; try { await saveSettings({ [CLOSED]: pressed! }); } catch (e) { error = e ?? new Error("Not saved"); } } while (mine !== presses);
    saving = false;
    if (error) { pressed = null; void import("../../../ui").then((m) => m.oops(error), () => {}); }
    else { arrived(); ctx.after(ARRIVES, () => { if (mine === presses) { pressed = null; draw(); } }); }
    draw();
  };
  // On the window, on the way down: before every listener of Roblox, whose drawer would flip too, unseen
  ctx.on(window, "click", (e) => {
    const o = now();
    if (!(e.target instanceof Element && e.target.closest(MENU_BTN)) || !ownsMenuButton(o, width())) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.isTrusted) return;
    pressed = !o.hidden; presses++;
    draw();
    if (!saving) void store();
  }, { capture: true });
};
