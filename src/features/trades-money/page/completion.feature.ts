// "Game completion" beside the heading of Roblox's Badges section. The window loads, and reads, on a press only.
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";

// by its link: the heading's text is in the viewer's language
const BADGES = `.profile-content>.profile-carousel a[href*="/inventory"][href$="#!/badges"]:has(h2)`;
export const feature: Feature = { on: "completion.enabled", pages: ["profile"], when: { near: BADGES } };

export const start: Start = (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  ctx.style("#rx-done{float:inline-end;margin-block:-2px;margin-inline-end:-10px}.profile-content:has(>#rx-ptabs) #rx-done{margin-inline-end:60px}"); // with the tabs of profile/sections.feature.ts: left of their "See all"
  const host = h("div", { id: "rx-done" }), root = mount(host, { signal: ctx.signal }); // 32 px in a line of 28: nothing below moves. Its text ends where the tiles do
  const open = button({ label: "Game completion", kind: "quiet", size: "s", onPress: () => {
    open.set({ busy: true });
    return import("../completion/view").then((m) => { if (!ctx.signal.aborted) m.openCompletion(ctx, uid); }).finally(() => open.set({ busy: false }));
  } });
  root.box.append(open.el);
  ctx.place(host, { at: BADGES, where: "after" });
};
