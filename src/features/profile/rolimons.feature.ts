// What this player is worth, in a card to the right of their name, on every profile: Rolimons' value and RAP. Rolimons doesn't know them: the RAP of
// Roblox's own list of their Limiteds. RAP alone is never called value. No answer at all: no card. The worker asks Rolimons, at most once per 10 minutes.
import { h, type Feature, type Start } from "../../core";
import { many, number, robux } from "../../core/format";
import { viewer } from "../../core/net";
import { mask } from "../../ui";
import { iExternal } from "../../ui/icons";
import { COUNTS, enter, icon } from "./page.shared";

/** Roblox's column with the name and the @username. */
const NAMES = ".user-profile-header-info :has(>*>.stylistic-alts-username)", ROOM = 42, BROAD = 960;
// In a narrow window the room under the name is kept from the start. A wider one needs none: the card lies beside the name, or beside the @username when the name is long
export const feature: Feature = { on: { all: ["profileExtras.enabled", "profile.rolimons"] }, pages: ["profile"], when: { near: COUNTS }, slot: { at: NAMES, where: "last", height: `clamp(0px,(${BROAD}px - 100vw)*99,${ROOM}px)` } };

const WIDE = 240, GAP = 24;
const SPOT = "[data-rx-slot='profile/rolimons']";
const CSS = `${NAMES}{position:relative}
${SPOT}{position:relative;width:0;min-height:${ROOM}px!important}${SPOT}:is(.rx-beside,.rx-below){position:absolute;top:50%;left:var(--at);min-height:0!important}${SPOT}.rx-below{top:var(--top)}#rx-tags:has(+${SPOT}.rx-below){max-width:calc(var(--at) - 12px)}
[data-rx=rolimons]{position:absolute;top:2px;left:0;box-sizing:border-box;max-width:min(${WIDE}px,calc(100vw - 150px));height:40px;padding:1px 10px 3px;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-muted);font:400 12px/16px var(--rx-font);text-decoration:none;white-space:nowrap;transition:background-color var(--rx-dur-1) var(--rx-ease)}
[data-rx=rolimons]:hover{background:var(--rx-press)}[data-rx=rolimons]:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}[data-rx=rolimons][hidden]{display:none}
[data-rx=rolimons]>*{display:block;overflow:hidden;text-overflow:ellipsis}[data-rx=rolimons]>b{padding-inline-end:22px;color:var(--rx-text-strong);font:700 16px/20px var(--rx-font)}[data-rx=rolimons]>svg{position:absolute;top:6px;right:8px;width:14px;height:14px}
.rx-beside>[data-rx=rolimons]{top:-28px;left:${GAP}px;height:56px;padding:6px 14px 8px}.rx-beside>[data-rx=rolimons]>b{font-size:20px;line-height:26px}.rx-beside>[data-rx=rolimons]>svg{top:12px;right:12px}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, box = ctx.slot;
  if (!uid || !box || !await ctx.find(NAMES)) return;
  const big = h("b"), small = h("span"), card = h("a", { "data-rx": "rolimons", target: "_blank", rel: "noopener noreferrer", hidden: true }, big, icon(iExternal), small);
  box.append(card); // in there from now on: the room stays, also when nobody answers
  /** Beside the name when it fits between the name and what Roblox has at the right, else under it: right of the @username when that has the room, so nothing moves. */
  const seat = () => {
    const column = box.parentElement, info = column?.closest(".user-profile-header-info");
    if (!column || !info) return;
    let end = info.getBoundingClientRect().right;
    for (let e: Element = column; e !== info; e = e.parentElement!) for (let n = e.nextElementSibling; n; n = n.nextElementSibling) { const r = n.getBoundingClientRect(); if (r.width) end = Math.min(end, r.left); }
    // The name itself can come a moment later: 100 px for it. "Follows you" behind the @username too: 72 px, so the card stays where it is
    const { left, top, width } = column.getBoundingClientRect(), room = end - left, user = (column.querySelector(".stylistic-alts-username")?.getBoundingClientRect().right ?? 0) - left + 72;
    const beside = Math.max(width, 100, user), below = room - WIDE - GAP / 2, wide = innerWidth >= BROAD, where = !wide ? "" : room - beside >= WIDE + GAP * 1.5 ? "rx-beside" : below >= user ? "rx-below" : "";
    box.className = where;
    column.style.setProperty("--at", `${where === "rx-below" ? below : beside}px`); // on the column: the line with the tags needs it too
    box.style.setProperty("--top", `${column.firstElementChild!.getBoundingClientRect().bottom - top + 4}px`);
  };
  seat(); ctx.style(CSS); // first where, then how: else it stands under the name for a frame
  ctx.each(NAMES, (column) => { const size = new ResizeObserver(seat); size.observe(column); size.observe(column.closest(".user-profile-header-info")!); return () => size.disconnect(); });
  await ctx.again(async () => {
    const { limitedsOf, rolimonsPlayer, rolimonsPlayerLink } = await import("../trades-money/public"), p = await rolimonsPlayer(uid);
    let says: [string, string];
    if (p?.value) says = [robux(p.value), `Rolimons value${p.rap ? ` · RAP ${robux(p.rap)}` : ""}`];
    else if (p) says = [robux(p.rap), "RAP, no Rolimons value"];
    else {
      const l = await limitedsOf(ctx, uid, { ask: true }), rap = l.rows.reduce((s, r) => s + (r.rap ?? 0), 0);
      if (l.rows.length && !rap) return; // Limiteds without any price: unknown, not 0
      says = l.private ? ["Private", "Their Limiteds are hidden"] : l.rows.length ? [robux(rap), l.complete ? `RAP of ${many(l.rows.length, "Limited")}` : `RAP of their first ${number(l.rows.length)} Limiteds`] : ["R$ 0", "No Limiteds"];
    }
    if (ctx.signal.aborted) return;
    [big.textContent, small.textContent] = says;
    card.href = rolimonsPlayerLink(uid); card.title = "Open on Rolimons";
    if (viewer() === uid) mask(card, "robux"); // as on your own inventory
    seat(); void enter(card, { from: "fade" });
  });
};
