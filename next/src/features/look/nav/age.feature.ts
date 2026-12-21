// Your age group ("13+" or "<13") as a small label next to your name in the top bar.
import { h, type Feature, type Start } from "../../../core";
import { read, whoIs } from "../../../core/net";
import { enter, mask, pageCss } from "../../../ui";
import { ageLabel } from "./facts";

export const feature: Feature = { on: "bar.ageGroup", pages: "*", when: "idle" };

const CSS = ".rx-age{display:inline-flex;align-items:center;height:18px;margin-left:4px;padding:0 6px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);font:600 11px/1 var(--rx-font);color:var(--rx-text-muted)}";
export const start: Start = async (ctx) => {
  if (!await whoIs(ctx)) return;
  const label = await read(ctx, "https://users.roblox.com/v1/users/authenticated/age-bracket", { parse: ageLabel, private: true, maxAge: 600_000, retry: false }).catch(() => null);
  if (!label || ctx.signal.aborted) return;
  pageCss(CSS);
  const chip = mask(h("span", { class: "rx-age", title: label === "13+" ? "Your account is 13 or older" : "Your account is under 13" }, label), "personal");
  ctx.place(chip, { at: "#header li.age-bracket-label", where: "last" });
  void enter(chip, { from: "fade" });
};
