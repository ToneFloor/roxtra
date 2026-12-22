// One of ROXTRA's buttons in the top bar, left of your name. Always in the same order, whichever loads first; the Layout editor can order and hide
// them (layout/live.ts). Other areas get this through public.ts.
import { h, hides, watchSettings, type Ctx } from "../../../core";
import { enter, exit, iconButton, mask, mount, pageCss } from "../../../ui";
import type { Part } from "../streamer/parts";
import { ICONS, OWN } from "../layout/live";

const ORDER = ["friends", "messages", "funds", "privacy", "beta"] as const;
export type TopBarOptions = {
  readonly id: typeof ORDER[number]; readonly label: string; readonly icon: string;
  /** A link, or what to open under the button (openPopover(at, ...)). While it is on its way the button waits. */
  readonly href?: string; readonly open?: (at: HTMLElement) => unknown;
  /** Fetch the code that `open` needs: called when the button is pointed at. */
  readonly load?: () => unknown;
};
export type TopBarButton = {
  /** A number on the button's corner, or beside the icon (`wide`). null: none. `said` is read out after the label: "3 waiting", and only while streamer mode shows `part`. */
  value(text: string | null, part: Part, said?: string, wide?: boolean): void;
  /** Take it away before the feature stops. */
  remove(): void;
};
/** Roblox's bar floats: logo 175 px, links a third of the window, search 15 to 25 %. With three or more of ours the right side no longer fits (at 1141, 1280 and 1521)
 *  and drops onto the page. Then the links take only the room they need, and the search box gives way. */
const FIT = "#header .container-fluid:has(.rx-bar~.rx-bar~.rx-bar)";
// 32 px in Roblox's 40 px bar. A phone's bar has no room left. --rx-bar-*: the blue bar's own colours (appearance.ts)
const LI = `.${OWN}[data-rx-key]`, PAGE = `${LI}{margin:4px 1px;padding:0}${ORDER.map((id, i) => `${LI}[data-rx-key="bar:${id}"]{order:${i - ORDER.length}}`).join("")}@media (max-width:767px){${LI}{display:none}}@media (min-width:992px){${FIT},${FIT} #right-navigation-header{display:flex}${FIT} #right-navigation-header{flex:1;min-width:0}${FIT} .rbx-navbar{width:auto}${FIT} .navbar-search{flex:0 1 auto;min-width:0}${FIT} .rbx-navbar-right{flex:none;margin-left:auto}}`;
const CSS = `
.one{position:relative;display:flex;align-items:center;height:32px;color:var(--rx-bar-ink,var(--rx-text))}.one>.k-btn{width:32px;height:32px;min-width:0;padding:0;color:inherit}.one>.k-btn:hover{color:inherit}
.n{position:absolute;top:0;right:-3px;min-width:16px;box-sizing:border-box;padding:0 4px;border-radius:var(--rx-pill);background:var(--rx-bar-ink,var(--rx-text-strong));color:var(--rx-bar-paper,var(--rx-surface-1));font:700 10px/16px var(--rx-font);text-align:center;pointer-events:none}
.n.wide{position:static;padding:0 6px 0 0;background:none;color:inherit;font:600 14px/20px var(--rx-font)}
.panel{display:grid;gap:8px;width:300px;max-width:calc(100vw - 60px)}.panel h3{margin:0}.stack{display:grid;justify-items:start;gap:4px;margin:0 -12px}
.row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 12px;padding:10px 0;border-top:1px solid var(--rx-line)}:not(.row)+.row{margin-top:12px}`;

/** Inside what you open, `.panel` (300 px, for an h3 and a body), `.stack` and `.row` are ready to use. */
export function topBarButton(ctx: Pick<Ctx, "signal" | "on" | "place">, { id, label, icon, href, open, load }: TopBarOptions): TopBarButton {
  pageCss(PAGE);
  const host = h("div"), li = h("li", { class: OWN, "data-rx-key": `bar:${id}`, "data-rx-name": label }, host), root = mount(host, { signal: ctx.signal, closed: true, css: CSS });
  let told = "", kind: Part = "robux";
  const name = () => b.set({ label: told && !hides(kind) ? `${label}, ${told}` : label }); // the label is also what the button says when pointed at
  const press = async () => {
    b.set({ busy: true });
    try { await open!(b.el); name(); } catch { if (!ctx.signal.aborted) b.set({ label: "Couldn't load, try again" }); } finally { b.set({ busy: false }); }
  };
  const b = iconButton({ label, icon, ...(href ? { href } : { onPress: () => void press() }) }), one = h("div", { class: "one" }, b.el);
  let mark: HTMLElement | null = null;
  root.box.append(one);
  ctx.signal.addEventListener("abort", watchSettings(name), { once: true });
  if (load) ctx.on(b.el, "pointerenter", () => { void Promise.resolve().then(load).catch(() => {}); }, { once: true });
  const out = ctx.place(li, { at: ICONS, where: "first" });
  void enter(one, { from: "fade" });
  return {
    value(text, part, said, wide = false) {
      told = text !== null && said ? said : ""; kind = part; name();
      if (text === null) { if (mark) void exit(mark, { to: "scale" }); mark = null; return; }
      if (mark) { mark.textContent = text; return; }
      mark = mask(h("span", { class: `n${wide ? " wide" : ""}`, "aria-hidden": "true" }, text), part);
      one.append(mark);
      void enter(mark, { from: wide ? "fade" : "scale" });
    },
    remove: () => void out(),
  };
}
