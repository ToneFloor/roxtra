// The empty line for the tags under the name, there when Roblox draws the name. No slot of the core's: that one keeps it on your own profile too,
// where hardly ever a tag comes and no button.
import { h, type Feature, type Start } from "../../../core";
import { viewer } from "../../../core/net";
import { target } from "./header";

export const feature: Feature = { on: "tags.profile", pages: ["profile"], when: "dom" };
export const start: Start = (ctx) => {
  const user = target();
  if (user) ctx.place(h("div", { id: "rx-tags", style: { minHeight: viewer() === user ? "0" : "32px" } }), { at: ".user-profile-header :has(>.stylistic-alts-username)", where: "after" });
};
