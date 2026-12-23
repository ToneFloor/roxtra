// For Roblox Plus members, whose private servers show no price: an info mark beside it says what the server costs without Plus.
// Derived from RoValra (GPL-3.0) src/content/features/games/plusPrivateServerTooltip.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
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
/** null: free for everybody, or Roblox did not say. */
export const priceOf = (raw: unknown): number | null => { const n = Number((raw as { privateServerPriceRobux?: unknown } | null)?.privateServerPriceRobux); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export const start: Start = async (ctx) => {
  const universe = (await ctx.find(gameMeta(ctx.page.id)))?.dataset["universeId"] ?? "";
  if (!/^[1-9]\d{0,15}$/.test(universe) || !viewer()) return;
  const plus = await hasPlus(ctx);
  if (plus === null) throw new Error("Roblox did not say who has Plus"); // the core starts this again later
  if (!plus) return;
  const price = await read(ctx, `https://apis.roblox.com/cloud/v2/universes/${universe}`, { maxAge: 600_000, retry: false, parse: priceOf }); // a failed read is let out: the core starts this again later
  if (!price || ctx.signal.aborted) return;
  const text = `Without Roblox Plus: ${robux(price)} a month`, host = h("span", { id: "rx-ps-plus", style: { display: "inline-flex", verticalAlign: "text-bottom", marginInlineStart: "4px" } });
  const mark = h("span", { class: "muted", tabindex: 0, role: "img", "aria-label": text, style: { display: "flex" } }, icon(iInfo, 16));
  mount(host, { signal: ctx.signal }).box.append(mark);
  tooltip(mark, text);
  ctx.place(host, { at: PRICE, where: "last" });
};
