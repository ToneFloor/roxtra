// The empty line for the tags under the name, there when Roblox draws the name. No slot of the core's: that one keeps it on your own profile too,
// where hardly ever a tag comes and no button.
import { h, type Feature, type Start } from "../../../core";
import { viewer } from "../../../core/net";
import { target } from "./header";

export const feature: Feature = { on: "tags.profile", pages: ["profile"], when: "now" };
export const start: Start = (ctx) => {
  const user = target(), line = h("div", { id: "rx-tags", style: { minHeight: "32px" } });
  const css = ctx.style(".user-profile-header :has(>.stylistic-alts-username:empty)+#rx-tags{visibility:hidden}"); // the name comes up to seconds after its place: until then our line would stand there alone
  ctx.after(30_000, () => css("")); // no name at all
  if (user) ctx.place(line, { at: () => {
    const name = document.querySelector(".user-profile-header :has(>.stylistic-alts-username)");
    if (name && !line.isConnected && viewer() === user) line.style.minHeight = "0"; // this early the page may not have said yet who you are
    return name;
  }, where: "after" });
};
