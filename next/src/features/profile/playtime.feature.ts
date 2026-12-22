// "Your playtime" at the end of your own profile. This file only asks whose profile it is; the card is fetched for you alone.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";

export const feature: Feature = { on: "profile.playtime", pages: ["profile"], when: "idle" };
export const start: Start = async (ctx) => { const me = viewer(); if (me && ctx.page.id === me) await (await import("./playtimeCard")).playtimeCard(ctx, me); };
