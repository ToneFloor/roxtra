// A ROXTRA tab beside Roblox's own. Shared state: only one tab, ours or Roblox's, is open at a time.
import { h, type Ctx } from "../../core";

const TABS = "#horizontal-tabs", PANES = ".tab-content.rbx-tab-content";
/** Roblox's page writes the address of a pressed tab itself: "#!/" and what its link says after "#". A link that already had "!/" came out as "#!/!/subplaces" (live, 2026-12-21). */
export const tabName = (hash: string): string => hash.replace(/^#(?:!\/)*/, "");
type Open = { close(giveBack: boolean): void };
let current: Open | null = null;

export type TabOptions = { /** The pane's id; the tab's is `tab-<id>` unless `tab` says otherwise. */ id: string; tab?: string; label: string; hash: string; /** Every time it opens. */ open(pane: HTMLElement): void; close?(): void };
export type Tab = { /** Take the tab away for now, or bring it back. */ show(on: boolean): void };
/** null when the page has no tabs. The pane is empty; fill it in `open`. */
export async function addTab(ctx: Ctx, o: TabOptions): Promise<Tab | null> {
  const [tabs, panes] = await Promise.all([ctx.find(TABS, 20_000), ctx.find(PANES, 20_000)]);
  const name = tabName(o.hash), here = () => tabName(location.hash) === name;
  const tabId = o.tab ?? `tab-${o.id}`;
  if (!tabs || !panes || document.getElementById(tabId)) return null;
  const li = h("li", { id: tabId, class: `rbx-tab tab-${o.id}` }, h("a", { class: "rbx-tab-heading", href: `#${name}` }, h("span", { class: "text-lead" }, o.label)));
  const pane = h("div", { id: o.id, class: `tab-pane ${o.id}` });
  ctx.style(`${TABS}{display:flex!important;flex-wrap:nowrap}${TABS}>li{flex:1 1 auto!important;width:auto!important;min-width:0;float:none!important}`);
  ctx.place(li, { at: TABS, where: "last" });
  ctx.place(pane, { at: PANES, where: "last" });

  let theirs: Element[] = []; // Roblox's open tab and pane, to give them back
  const active = () => [...document.querySelectorAll(`${TABS} > li.active, ${PANES} > .tab-pane.active`)];
  const me: Open = { close(giveBack) {
    if (current !== me) return;
    current = null;
    li.classList.remove("active"); pane.classList.remove("active");
    o.close?.();
    if (giveBack && !active().length) for (const el of theirs) if (el.isConnected) el.classList.add("active");
  } };
  // Roblox's page follows the address too and opens a tab of its own for one it doesn't know, after our press: take ours back
  const hold = () => {
    if (current !== me || !here()) return;
    for (const el of active()) if (el !== li && el !== pane) el.classList.remove("active");
    li.classList.add("active"); pane.classList.add("active");
  };
  const open = () => {
    if (current === me) { hold(); return; }
    const before = active().filter((el) => !el.id.startsWith("rx-") && !el.id.startsWith("tab-rx-"));
    current?.close(false);
    if (before.length) theirs = before; else theirs = [...document.querySelectorAll(`#tab-about, #about`)];
    for (const el of active()) el.classList.remove("active");
    current = me;
    li.classList.add("active"); pane.classList.add("active");
    o.open(pane);
    for (const ms of [50, 300]) ctx.after(ms, hold);
    ctx.after(300, () => { if (current === me && here() && location.hash !== o.hash) history.replaceState(history.state, "", o.hash); }); // once, never a fight over the address
  };
  let off = false;
  const follow = () => { if (here() && !off) open(); else me.close(true); };

  ctx.on(li, "click", (e) => {
    e.preventDefault(); e.stopPropagation();
    open();
    if (location.hash !== o.hash) location.hash = o.hash;
  });
  ctx.on(document, "click", (e) => {
    const hit = (e.target as Element | null)?.closest?.(`${TABS} > li`);
    if (!hit || hit === li || current !== me) return;
    me.close(false);
    // Roblox may think its tab is still open and do nothing: open what was pressed ourselves
    ctx.after(50, () => { if (!current && !active().length) for (const el of [hit, document.getElementById(hit.id.replace(/^tab-/, ""))]) el?.classList.add("active"); });
  }, { capture: true });
  ctx.url(follow); // at once when the address changes
  ctx.on(window, "hashchange", follow); // and after Roblox's own code heard of it
  ctx.undo(() => me.close(true));
  follow();
  return { show(on) { off = !on; li.style.display = on ? "" : "none"; follow(); } };
}
