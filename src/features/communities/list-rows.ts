// What this area adds to one of Roblox's rows in the Communities list: star, folder button, your role, members, funds, quick links.
// The row is Roblox's link, so every press on ours is kept away from it.
import { h, type Ctx } from "../../core";
import { many, robux } from "../../core/format";
import { icon, mask, real } from "../../ui";
import { iFolder, iStar } from "../../ui/icons";
import { counted } from "./format";
import { quickLinks, type Mine } from "./list";

/** The lines under the name. What a row shows on hover fades in over them, so no row ever changes its height and the name stays readable. */
const LINES = ".group-list-item-info>:not(:first-child,.rx-gl-links,.rx-gl-tools)";
/** Pointed at with a mouse, or reached with the keyboard. A focus left by a click does not count: a click never focuses our own controls (see inner). No :has(): slow on long lists. */
const KEYS = ":focus-visible,:focus-within:not(:focus)", OPEN = `.groups-list-item:is(:hover,${KEYS})`;
export const ROW_CSS = `[data-rx-flex]{display:flex!important;flex-direction:column}
.groups-list-item[data-rx-gl]{position:relative}
.groups-list-item[data-rx-gl] .group-list-item-info{position:relative}
.rx-gl-meta{display:flex;gap:6px;height:16px;margin-top:2px;overflow:hidden;white-space:nowrap;font:12px/16px var(--rx-font);color:var(--rx-text-muted)}
/* Roblox drew no line of its own: ours is as high as two, or the links would reach the name */
.rx-gl-meta:nth-child(2){height:34px}
/* the same height, on a row that was not near the screen yet and has no line of ours */
[data-rx-wait] .group-list-item-info::after{content:"";display:block;height:16px;margin-top:2px}[data-rx-wait] .group-list-item-info>:only-child{margin-bottom:18px}
.rx-gl-meta>*{flex:none}.rx-gl-meta>.rx-gl-role{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.rx-gl-own{padding:0 6px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font-weight:600}
.rx-gl-links{position:absolute;left:0;bottom:0;display:grid;grid-template-columns:auto auto;gap:2px 12px;font:600 12px/16px var(--rx-font);color:var(--rx-text-strong)}
.rx-gl-links span{cursor:pointer}.rx-gl-links span:is(:hover,:focus-visible){text-decoration:underline}
.rx-gl-tools{position:absolute;right:0;bottom:3px;display:flex;gap:2px}
.rx-gl-tools button{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-muted);cursor:pointer}
.rx-gl-tools button:hover{color:var(--rx-text-strong)}.rx-gl-tools button:focus-visible{outline:2px solid var(--rx-focus);outline-offset:1px}
${LINES},.rx-gl-links,.rx-gl-tools button{transition:opacity var(--rx-dur-1) var(--rx-ease)}
.rx-gl-links,.rx-gl-tools button{opacity:0;pointer-events:none}
.rx-gl-tools button:is([aria-pressed=true],[aria-expanded=true]),${OPEN} :is(.rx-gl-links,.rx-gl-tools button){opacity:1;pointer-events:auto}
[data-rx-pin] ${LINES}{padding-right:32px}${OPEN} ${LINES}{padding-right:62px}
${OPEN}[data-rx-links] ${LINES}{opacity:0}
/* a finger: always the buttons, and never a link it could not see before the tap */
@media (hover:none){.rx-gl-tools button{opacity:1;pointer-events:auto}[data-rx-gl] ${LINES}{padding-right:62px}
.groups-list-item[data-rx-links]:not(${KEYS}) .rx-gl-links{opacity:0;pointer-events:none}.groups-list-item[data-rx-links]:not(${KEYS}) ${LINES}{opacity:1}}
.rx-gl-tools [aria-pressed=true]{background:none;color:var(--rx-text-strong)}.rx-gl-tools [aria-pressed=true] svg{fill:currentColor}
.groups-list-item[data-rx-fold]{margin-left:18px!important;border-left:2px solid var(--rx-line)}
.groups-list-item[draggable=true]:not(.rx-gx-add):hover{cursor:grab}
.groups-list-sidebar[data-rx-compact] .groups-list-item{padding-top:4px!important;padding-bottom:4px!important;min-height:0!important}
.groups-list-sidebar[data-rx-compact] :is(.groups-list-item-thumbnail,.groups-list-item-thumbnail img){width:32px!important;height:32px!important;min-width:32px!important}`;

export type Dress = { info: Mine | undefined; funds: number | undefined; pinned: boolean; folders: boolean };
export type Presses = { pin(id: number): void; folder(id: number, from: HTMLElement): void };

/** Our own control inside Roblox's link. */
function inner(ctx: Ctx, el: HTMLElement, run: () => void): HTMLElement {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  ctx.on(el, "click", (e) => { stop(e); if (real(e)) run(); });
  // a press gives no focus. On a button it drags nothing either. The quick links lie in the middle of the card, which must still be dragged there:
  // Chrome starts no drag of the card from something inside it that takes the focus, so for the press they can't
  ctx.on(el, "mousedown", (e) => { if (el.localName === "button") e.preventDefault(); else { el.removeAttribute("tabindex"); ctx.after(0, () => { el.tabIndex = 0; }); } });
  ctx.on(el, "keydown", (e) => { if (e.key === "Enter" || (e.key === " " && el.localName === "button")) { stop(e); if (!e.repeat && real(e)) run(); } });
  return el;
}

/** Puts our parts on a row. The result updates them, and takes them off again. */
export function dress(ctx: Ctx, row: HTMLElement, id: number, press: Presses): { id: number; set(d: Dress): void; off(): void } {
  const info = row.querySelector<HTMLElement>(".group-list-item-info") ?? row, says = info.textContent ?? ""; // Roblox may print members and "Owned" itself
  const pin = inner(ctx, h("button", { type: "button", class: "rx-gl-pin", "data-gid": id }, icon(iStar, 16)), () => press.pin(id));
  const into = inner(ctx, h("button", { type: "button", class: "rx-gl-into" }, icon(iFolder, 16)), () => press.folder(id, into));
  const tools = h("span", { class: "rx-gl-tools" }, into, pin), meta = h("span", { class: "rx-gl-meta" });
  let links: HTMLElement | null = null, drawn = "";
  row.dataset["rxGl"] = "1";
  info.append(meta, tools); // the line is there from the start: facts that come later move nothing
  return {
    id,
    set({ info: g, funds, pinned, folders }) {
      const name = g?.name ?? "community";
      pin.setAttribute("aria-pressed", String(pinned)); pin.title = pinned ? "Unpin" : "Pin to the top"; pin.setAttribute("aria-label", `${pinned ? "Unpin" : "Pin"} ${name}`);
      into.hidden = !folders; into.style.display = folders ? "" : "none"; into.title = "Move to a folder"; into.setAttribute("aria-label", `Move ${name} to a folder`);
      row.toggleAttribute("data-rx-pin", pinned);
      const want = JSON.stringify([g, funds]);
      if (!g || (want === drawn && meta.isConnected)) return;
      drawn = want;
      meta.replaceChildren(...[
        g.owned ? !/\bOwned\b/i.test(says) && h("span", { class: "rx-gl-own", title: "You own this community" }, "Owner") : g.role && h("span", { class: "rx-gl-role", title: `Your role: ${g.role} (rank ${g.rank})` }, g.role),
        g.members !== null && !/member/i.test(says) && h("span", { title: many(g.members, "member") }, counted(g.members, "member")),
        funds !== undefined && mask(h("span", { class: "rx-gl-funds", title: "Community funds (only you see this)" }, robux(funds)), "robux"),
      ].filter((x): x is HTMLSpanElement => x instanceof HTMLElement));
      if (!meta.isConnected) info.append(meta);
      row.toggleAttribute("data-rx-links", !!g.owned);
      if (g.owned && !links) links = h("div", { class: "rx-gl-links" }, ...quickLinks(id).map(([label, href]) => inner(ctx, h("span", { role: "link", tabindex: 0, "data-href": href }, label), () => location.assign(href))));
      if (g.owned) info.append(links!); else links?.remove();
    },
    off() { for (const el of [tools, meta, links]) el?.remove(); for (const a of ["data-rx-gl", "data-rx-pin", "data-rx-links"]) row.removeAttribute(a); },
  };
}
