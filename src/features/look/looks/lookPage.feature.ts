// The look's own layout for the pages that have one. Rules in looks.ts.
import type { Feature, Start } from "../../../core";
import { sheet } from "../sheet";
import { lookPage } from "./looks";

export const feature: Feature = { on: { id: "look.style", not: "off" }, pages: ["game", "trades", "profile", "friends", "inventory"], when: "now" };

export const start: Start = (ctx) => {
  const put = sheet(ctx, "roxtra-look-page"), draw = () => put(lookPage(ctx.page.name, ctx.get("games.smallThumb")));
  draw();
  ctx.watch(["games.smallThumb"], draw);
};
