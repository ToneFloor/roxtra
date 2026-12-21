// What the header above Roblox's settings does once it is used: the two sides, the search, the list of sections. It loads when the pointer or
// the focus comes to the header, or right away when the address asks for ROXTRA. The panel itself loads when it is opened or searched.
import type { Ctx } from "../../../core";
import { isTabHash } from "../account-url";
import type { App } from "../view/app";
import { LINK, LIST, type Bar, type Drive } from "./link";

export function drive(ctx: Ctx, bar: Bar): Drive {
  const { q, browse, roxtra, view, frame, list, layout, show, say } = bar;
  let active = bar.active, app: App | null = null, state: "" | "loading" | "failed" = "";

  // Page scripts are hostile: nothing they make up gets past here, in the header or in the panel. (The panel opens its file picker itself.)
  for (const type of ["click", "change", "input", "submit", "keydown", "dblclick", "auxclick"]) ctx.on(frame, type, (e) => {
    if (e.isTrusted || (type === "click" && e.composedPath()[0] instanceof HTMLInputElement && (e.composedPath()[0] as HTMLInputElement).type === "file")) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, { capture: true });

  /** The list of sections, behind a button on narrow screens: Roblox's, or the panel's topics. */
  function menu(open: boolean): void {
    if (!view.hidden) app?.menu(open);
    browse.ariaExpanded = String(open);
    layout()?.toggleAttribute("data-rx-browse", open && !!view.hidden);
  }
  function render(): void {
    const results = /[\p{L}\p{N}]/u.test(q.value), open = results || active;
    if (view.hidden === open) menu(false);
    show(open, results ? null : active, !!app);
    if (open && !app && !state) void load();
  }
  function choose(on: boolean): void {
    active = on; q.value = "";
    if (on && state === "failed") state = "";
    menu(false); render(); app?.search();
    scrollTo(0, 0);
  }
  const ready = () => import("./panel"); // the core keeps it, and fetches again after a failure
  async function load(): Promise<void> {
    state = "loading";
    say("Loading Roxtra settings…");
    try {
      app = await (await ready()).mountPanel(view, {
        signal: ctx.signal,
        search: { get: () => q.value, set: (v) => { q.value = v; }, focus: () => q.focus() },
        menu: () => { let group = ""; return [...list()?.querySelectorAll<HTMLAnchorElement>(LINK) ?? []].map((link) => ({ link, group: group = link.parentElement?.dataset["rxGroup"] ?? group })); },
        open(link) { if (!list()?.contains(link)) return; choose(false); link.click(); (link.offsetWidth ? link : browse).focus({ preventScroll: true }); },
        chosen() { active = true; render(); },
        topics: (open) => { browse.ariaExpanded = String(open); },
      });
      state = "";
      if (!ctx.signal.aborted) render();
    } catch {
      if (ctx.signal.aborted) return;
      state = "failed";
      say("Could not load Roxtra settings.", () => { state = ""; render(); });
    }
  }
  const warm = () => { void ready().catch(() => {}); };
  for (const type of ["pointerenter", "focus"]) ctx.on(roxtra, type, warm, { once: true });
  if (roxtra.matches(":hover,:focus")) warm(); // the pointer was there before this file

  // Roblox changed its menu under a search: look again there, without a jump to the top
  let late = () => {};
  const refresh = () => { late(); late = ctx.after(60, () => { if (q.value) app?.redraw(); }); };
  ctx.each(`${LIST} ${LINK}`, () => { refresh(); return refresh; });

  let wait = () => {};
  const find = () => { render(); app?.search(); };
  ctx.on(document, "click", (e) => { if (e.target instanceof Element && e.target.closest(`${LIST} ${LINK}`)) menu(false); }, { capture: true });
  ctx.on(document, "keydown", (e) => {
    if (!e.isTrusted || e.key !== "Escape") return;
    if (q.value && q.matches(":focus")) { q.value = ""; wait(); find(); } // Firefox doesn't do it by itself
    if (browse.ariaExpanded !== "true") return;
    menu(false);
    if (e.target instanceof Node && layout()?.contains(e.target)) browse.focus();
  });
  // Back and Forward move between Roblox's own sections: show them. Roblox rewriting a hash it doesn't know is no reason to close.
  if (window.navigation) ctx.on(window.navigation, "currententrychange", (e) => { if ((e as NavigationCurrentEntryChangeEvent).navigationType === "traverse" && !isTabHash(location.hash) && !view.hidden) choose(false); });

  return { choose, render, browse: () => menu(browse.ariaExpanded !== "true"), typed() { menu(false); wait(); if (q.value) wait = ctx.after(120, find); else find(); } };
}
