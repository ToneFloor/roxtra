// Asks for the games you opened last before Roblox draws Home. The Continue row loads when it comes on screen and finds the answer there, so its order
// does not change under the pointer. Only the asking is here: the row's code would make up a third of the page's start.
import type { Feature, Start } from "../../../core";
import { read, whoIs } from "../../../core/net";
import { recentUrl } from "./recent.shared";

export const feature: Feature = { on: "home.continueAccurate", pages: ["home"], when: "dom" };
export const start: Start = async (ctx) => { if (await whoIs(ctx)) await read(ctx, recentUrl(ctx.page), { private: true, retry: false, parse: () => null }).catch(() => {}); };
