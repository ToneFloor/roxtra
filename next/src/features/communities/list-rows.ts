// What this area adds to one of Roblox's rows in the Communities list: star, folder button, your role, members, funds, quick links.
// The row is Roblox's link, so every press on ours is kept away from it.
import { h, type Ctx } from "../../core";
import { icon, mask, real } from "../../ui";
import { iFolder, iStar } from "../../ui/icons";
import { compact, full } from "./format";
import { quickLinks, type Mine } from "./list";

export const ITEM = ".groups-list-item";
export const ROW_CSS = `[data-rx-flex]{display:flex!important;flex-direction:column}
.groups-list-item[data-rx-gl]{position:relative}
.rx-gl-meta{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;margin-top:2px;font:12px/16px var(--rx-font);color:var(--rx-text-muted)}
.rx-gl-own{padding:0 6px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font-weight:600}
.rx-gl-links{display:none;flex-wrap:wrap;gap:2px 10px;margin-top:4px;font:600 12px/16px var(--rx-font);color:var(--rx-text-strong)}
.rx-gl-links span{cursor:pointer}.rx-gl-links span:is(:hover,:focus-visible){text-decoration:underline}
.rx-gl-tools{position:absolute;top:4px;right:4px;display:flex;gap:2px}
.rx-gl-tools button{display:none;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-muted);cursor:pointer}
.rx-gl-tools button:hover{color:var(--rx-text-strong)}.rx-gl-tools button:focus-visible{outline:2px solid var(--rx-focus);outline-offset:1px}
.groups-list-item:is(:hover,:focus-within) .rx-gl-tools button,.rx-gl-tools button:is([aria-pressed=true],[aria-expanded=true]){display:grid}
.groups-list-item:is(:hover,:focus-within) .rx-gl-links{display:flex}
@media (hover:none){.rx-gl-tools button{display:grid}}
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
  // the focus stays where it is: moving it would close another row's quick links and shift this row away under the pointer, so the click would open the community
  ctx.on(el, "mousedown", (e) => e.preventDefault());
  ctx.on(el, "keydown", (e) => { if (e.key === "Enter" || (e.key === " " && el.localName === "button")) { stop(e); if (!e.repeat && real(e)) run(); } });
  return el;
}

/** Puts our parts on a row. The result updates them, and takes them off again. */
export function dress(ctx: Ctx, row: HTMLElement, id: number, press: Presses): { set(d: Dress): void; off(): void } {
  const info = row.querySelector<HTMLElement>(".group-list-item-info") ?? row, says = info.textContent ?? ""; // Roblox may print members and "Owned" itself
  const pin = inner(ctx, h("button", { type: "button", class: "rx-gl-pin", "data-gid": id }, icon(iStar, 16)), () => press.pin(id));
  const into = inner(ctx, h("button", { type: "button", class: "rx-gl-into" }, icon(iFolder, 16)), () => press.folder(id, into));
  const tools = h("span", { class: "rx-gl-tools" }, into, pin), meta = h("span", { class: "rx-gl-meta" });
  let links: HTMLElement | null = null, drawn = "";
  row.dataset["rxGl"] = "1";
  row.append(tools);
  return {
    set({ info: g, funds, pinned, folders }) {
      const name = g?.name ?? "community";
      pin.setAttribute("aria-pressed", String(pinned)); pin.title = pinned ? "Unpin" : "Pin to the top"; pin.setAttribute("aria-label", `${pinned ? "Unpin" : "Pin"} ${name}`);
      into.hidden = !folders; into.style.display = folders ? "" : "none"; into.title = "Move to a folder"; into.setAttribute("aria-label", `Move ${name} to a folder`);
      row.toggleAttribute("data-rx-pin", pinned);
      const want = JSON.stringify([g, funds]);
      if (!g || (want === drawn && meta.isConnected)) return;
      drawn = want;
      meta.replaceChildren(...[
        g.owned ? !/\bOwned\b/i.test(says) && h("span", { class: "rx-gl-own", title: "You own this community" }, "Owner") : g.role && h("span", { title: `Your role: ${g.role} (rank ${g.rank})` }, g.role),
        g.members !== null && !/member/i.test(says) && h("span", { title: `${full(g.members)} members` }, `${compact(g.members)} members`),
        funds !== undefined && mask(h("span", { class: "rx-gl-funds", title: "Community funds (only you see this)" }, `R$ ${full(funds)}`), "robux"),
      ].filter((x): x is HTMLSpanElement => x instanceof HTMLElement));
      info.append(meta);
      if (g.owned && !links) links = h("div", { class: "rx-gl-links" }, ...quickLinks(id).map(([label, href]) => inner(ctx, h("span", { role: "link", tabindex: 0, "data-href": href }, label), () => location.assign(href))));
      if (links) info.append(links);
    },
    off() { for (const el of [tools, meta, links]) el?.remove(); for (const a of ["data-rx-gl", "data-rx-pin"]) row.removeAttribute(a); },
  };
}
