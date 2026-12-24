// Remembers that you opened this item (recent.ts). Asks Roblox nothing about the item.
import { report, type Feature, type Start } from "../../core";
import { wait } from "../../core/again";
import { viewer } from "../../core/net";
import { itemOf, visited } from "./page.shared";
import { changeRecent } from "./recent";

export const feature: Feature = { on: { all: ["items.extras", "items.recent"] }, pages: ["item", "bundle"], when: "idle" };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), me = item && viewer();
  if (!me) return; // signed out: no history for anybody
  // Roblox draws the heading late, half a minute on a busy computer, and bundle pages may use another one: then the tab's title has the name
  let name = "";
  while (!name && !ctx.signal.aborted) {
    const heading = await ctx.find(".item-details-name-row h1, h1.item-details-name-row, .item-name-container h1", 20_000);
    name = ((heading?.textContent ?? "").trim() || document.title.replace(/\s*-\s*Roblox.*$/i, "").trim()).replace(/^roblox$/i, "");
    if (!name) await wait(1000); // the heading can be there before its text
  }
  if (ctx.signal.aborted) return;
  try { await changeRecent(me, { do: "view", item, name, at: Date.now() }); visited.tell(ctx, true); } catch (e) { report(ctx.name, e); } // what is saved stays as it is
};
