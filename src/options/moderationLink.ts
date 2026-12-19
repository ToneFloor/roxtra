import { h } from "../shared/dom";

export function moderationLink(cls: string) {
  return h("a", { class: cls, href: "https://www.roblox.com/login?returnUrl=%2Fnot-approved", target: "_blank", rel: "noopener noreferrer" }, "Sign in on Roblox");
}
