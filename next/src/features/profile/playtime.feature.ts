// "Your playtime" at the end of your own profile. This file only asks whose profile it is; the card is fetched for you alone.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { CONTENT } from "./page.shared";

export const feature: Feature = { on: "profile.playtime", pages: ["profile"], when: { near: CONTENT } };
export const start: Start = async (ctx) => { const me = viewer(); if (me && ctx.page.id === me) await (await import("./playtimeCard")).playtimeCard(ctx, me); };
