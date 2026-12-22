import { h } from "../../core";
/** Roblox shows a banned account's notice right after its sign-in. */
export const moderationLink = (): HTMLElement => h("a", { href: "https://www.roblox.com/login?returnUrl=%2Fnot-approved", target: "_blank", rel: "noopener noreferrer" }, "Sign in on Roblox");
