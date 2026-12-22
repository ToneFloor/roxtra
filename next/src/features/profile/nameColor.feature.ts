// @username in the colour classic Roblox chat gives it.
import type { Feature, Start } from "../../core";
import { chatColor } from "./extraParse";
import { USERNAME } from "./page.shared";

export const feature: Feature = { on: "profile.usernameColor", pages: ["profile"], when: { appears: USERNAME } };
export const start: Start = (ctx) => {
  ctx.each(USERNAME, (el) => { // a little of the text colour: the pale ones are unreadable on white
    const c = chatColor(el.textContent ?? "");
    el.style.color = c ? `color-mix(in srgb,${c} 65%,var(--rx-text-strong))` : "";
    return () => { el.style.color = ""; };
  });
};
