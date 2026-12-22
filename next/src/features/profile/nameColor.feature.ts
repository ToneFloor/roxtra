// @username in the colour classic Roblox chat gives it.
import type { Feature, Start } from "../../core";
import { chatColor } from "./extraParse";
import { USERNAME } from "./page.shared";

export const feature: Feature = { on: "profile.usernameColor", pages: ["profile"], when: { appears: USERNAME } };
export const start: Start = (ctx) => {
  ctx.each(USERNAME, (el) => { el.style.color = chatColor(el.textContent ?? "") ?? ""; return () => { el.style.color = ""; }; });
};
