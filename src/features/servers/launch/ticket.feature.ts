// The worker needs a login ticket for the player that an agent starts. It has not got the key Roblox tied the login to, a page has: so the page asks,
// and never without a signature: nobody pressed a button here, and Roblox may take that for a stolen login.
import type { Feature, Start } from "../../../core";
import { askTicket } from "../public";
import { fetchTicket } from "./ticket";

export const feature: Feature = { on: "always", pages: ["home", "game"], when: { message: "rx-ticket" } };
export const start: Start = (ctx) => ctx.receive(askTicket, () => fetchTicket(undefined, false));
