// Members of Roblox Plus don't see what a private server costs without it: a small mark beside the price says so.
import { h, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { hasPlus } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { icon, mount } from "../../../ui";
import { tooltip } from "../../../ui/float.shared";
import { iInfo } from "../../../ui/icons";
import { gameMeta } from "../../games/public";

const PRICE = ".create-server-banner-text .private-server-price";
export const feature: Feature = { on: "plus.psTooltip", pages: ["game"], when: { near: PRICE } };

/** The price a month. null: free, or not said. */
export function priceOf(raw: unknown): number | null {
  const v = (raw as { privateServerPriceRobux?: unknown } | null)?.privateServerPriceRobux, n = typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v)) ? Number(v) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export const start: Start = async (ctx) => {
  if (!viewer() || !ctx.page.id) return;
  const plus = await hasPlus(ctx);
  if (ctx.signal.aborted || plus === false) return;
  if (plus === null) throw new Error("Roblox did not say whether you have Plus"); // the core tries again later
  const universe = Number((await ctx.find<HTMLElement>(gameMeta(ctx.page.id)))?.dataset["universeId"]);
  if (!Number.isSafeInteger(universe) || universe <= 0) return;
  const price = await read(ctx, `https://apis.roblox.com/cloud/v2/universes/${universe}`, { parse: priceOf, maxAge: 600_000 });
  if (price === null || ctx.signal.aborted) return;
  const text = `Without Roblox Plus: ${robux(price)} a month`, host = h("span", { id: "rx-ps-plus" });
  // no line height of its own, so Roblox's line keeps its height
  const mark = h("span", { class: "mark", role: "img", tabindex: "0", "aria-label": text }, icon(iInfo, 16));
  mount(host, { signal: ctx.signal, css: ":host{display:inline-block;height:16px;margin-inline-start:4px;vertical-align:text-bottom;line-height:0}.mark{display:inline-block;height:16px;color:var(--rx-text-muted);cursor:help}.mark:focus-visible{outline:2px solid var(--rx-focus);border-radius:50%}" }).box.append(mark);
  tooltip(mark, text);
  ctx.place(host, { at: PRICE, where: "after" });
};
