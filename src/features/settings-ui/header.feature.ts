// The ROXTRA side of Roblox's own settings page: a header above Roblox's menu with a switch and one search for both. Only what is seen at page
// start is here; what happens on a press or a letter is in panel/drive.ts. Roblox's links, routes and forms stay as they are: its view is
// hidden, never removed, so half-typed text survives.
import { h, type Feature, type Start } from "../../core";
import { iBell, iChart, iDown, iLayers, iLock, iPalette, iPeople, iPerson, iSearch, iShield, iStar } from "../../ui/icons";
import { onGear } from "../accounts/public";
import { isTabHash, wantsTab, withoutTab } from "./account-url";
import { iBox, iSliders } from "./view/icons";
import { logo, svg } from "./logo";
import ACCOUNT from "./panel/account-css";
import CSS from "./panel/header-css";
import { LINK, LIST, type Bar, type Drive } from "./panel/link";

export const feature: Feature = { on: "settings.inRoblox", pages: ["account"], when: { appears: LIST } };

// Roblox's own mark, the exact path of the site's .icon-logo-r
const mark = () => svg("M11.676 0 0 44.166 43.577 56l11.676-44.166zm20.409 35.827-12.177-3.308 3.264-12.342 12.182 3.308z", 18, "rb", "0 0 56 56");
/** Roblox's sections: our icon, and the group they are in when it is not the first one. */
const GROUPS = ["Account", "Billing", "Preferences"], ICONS: Readonly<Record<string, readonly [icon: string, group?: number]>> = {
  info: [iPerson], security: [iShield], privacy: [iLock], notifications: [iBell], billing: [iChart, 1], robux: [iBox, 1], subscriptions: [iStar, 1],
  "parental-controls": [iPeople, 2], "app-permissions": [iLayers, 2], "browser-preferences": [iPalette, 2] };

export const start: Start = (ctx) => {
  const host = h("div", { id: "roxtra-panel" }), shadow = host.attachShadow({ mode: "open" }), label = "Search Roblox and Roxtra";
  const button = (id: string, press: () => void, ...inside: (Node | string)[]) => h("button", { type: "button", id, onclick: (e: MouseEvent) => { if (e.isTrusted) press(); } }, ...inside);
  const roblox = button("roblox", () => { if (drive) drive.choose(false); else { todo = null; active = false; q.value = ""; show(false, false); scrollTo(0, 0); } }, mark(), "Roblox"), roxtra = button("roxtra", () => open(), logo(20), "Roxtra");
  const q = h("input", { type: "search", id: "q", placeholder: label, "aria-label": label, autocomplete: "off", spellcheck: "false" });
  const browse = button("browse", () => use((d) => d.browse()), "Browse", svg(iDown, 16));
  browse.ariaExpanded = "false";
  const view = h("div", { id: "view", hidden: true });
  const frame = h("div", null, h("div", { id: "bar" }, h("h1", null, mark(), "Settings"), h("div", { role: "group", "aria-label": "Settings for" }, h("i", { id: "pill" }), roblox, roxtra), h("label", { role: "search" }, svg(iSearch, 18), q), browse), view);
  shadow.append(h("style", null, CSS), frame);
  let active = wantsTab(location.search) || isTabHash(location.hash), drive: Drive | null = null, todo: ((d: Drive) => void) | null = null;
  if (wantsTab(location.search)) history.replaceState(history.state, "", location.pathname + withoutTab(location.search) + location.hash);
  const list = () => document.querySelector<HTMLElement>(LIST), layout = () => list()?.parentElement ?? null;

  const show: Bar["show"] = (on, side, ready) => {
    view.hidden = !on;
    browse.disabled = on && !ready;
    layout()?.toggleAttribute("data-rx-view", on);
    roblox.ariaPressed = String(side === false);
    roxtra.ariaPressed = String(side === true);
  };
  const say: Bar["say"] = (text, again) => view.replaceChildren(h("p", { class: "msg", role: again ? "alert" : "status" }, text, again && button("again", again, "Try again")));
  // the core keeps the file, and fetches it again after a failure
  const get = () => import("./panel/drive").then((m) => { if (!ctx.signal.aborted) drive ??= m.drive(ctx, { q, browse, roxtra, view, frame, list, layout, show, say, active }); });
  /** Do it with the part that loads on first use. Until that is there, the last press counts. */
  function use(run: (d: Drive) => void): void {
    if (drive) return run(drive);
    todo = run;
    get().then(() => { const now = todo; todo = null; if (drive) now?.(drive); }, () => {
      if (todo !== run || ctx.signal.aborted) return;
      show(active || !!q.value, q.value ? null : active);
      say("Could not load Roxtra settings.", () => use(run));
    });
  }
  function open(): void { active = true; use((d) => d.choose(true)); }

  ctx.style(ACCOUNT);
  // React may replace the menu, or everything around it: the header moves along with its state, and the new menu gets its groups and icons.
  ctx.each<HTMLElement>(LIST, (tabs) => {
    const box = tabs.parentElement!;
    box.dataset["rxAccount"] = "";
    if (drive) drive.render(); else show(active, active);
    return () => { for (const k of ["rxAccount", "rxBrowse", "rxView"]) delete box.dataset[k]; for (const el of box.querySelectorAll<HTMLElement>("[data-rx-group]")) delete el.dataset["rxGroup"]; };
  });
  ctx.each<HTMLAnchorElement>(`${LIST} ${LINK}`, (a) => {
    const icon = svg(ICONS[a.parentElement?.id ?? ""]?.[0] ?? iSliders, 20, "rx-section-icon");
    a.prepend(icon);
    let group = "";
    for (const li of a.closest(LIST)?.children ?? []) if (li instanceof HTMLElement && li.querySelector(LINK)) {
      const at = ICONS[li.id], g = at ? GROUPS[at[1] ?? 0]! : group || "Account";
      if (g !== group) li.dataset["rxGroup"] = g; else delete li.dataset["rxGroup"];
      group = g;
    }
    return () => icon.remove();
  });
  ctx.place(host, { at: layout, where: "first" });

  ctx.on(q, "input", (e) => { if (e.isTrusted) use((d) => d.typed()); });
  // on the way to the header: load before the press
  for (const type of ["pointerenter", "focusin"]) ctx.on(frame, type, () => { get().catch(() => {}); }, { once: true });
  ctx.url((u) => { if (isTabHash(u.hash)) open(); });
  ctx.undo(onGear("settings", open));
  if (active) { say("Loading Roxtra settings…"); use((d) => d.render()); }
};
