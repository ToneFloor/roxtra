// If your account is verified: the mark beside your name in the left menu. Roblox's top bar already shows its own, so there we add none.
// The idea is RoValra's (sidebarVerifiedBadgeEnabled), the code and the mark are ROXTRA's own.
import { h, readKeys, type Feature, type Start } from "../../../core";
import { person } from "../../../core/lookups";
import { whoIs } from "../../../core/net";

const LINK = '#left-navigation-container a[href$="/users/profile"]', NAME = '#left-navigation-container nav>ul>li:first-child>a[href$="/users/profile"]>div>span>span:first-child', KEY = "rx.verified", DAY = 86_400_000;
export const feature: Feature = { on: "ui.verifiedBadge", pages: "*", when: { near: LINK } };

type Kept = { uid: number; v: boolean; at: number };
export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return;
  let kept = await readKeys([KEY]).then((g) => g[KEY] as Kept | undefined, () => undefined);
  if (kept?.uid !== me || !(Date.now() - kept.at < DAY)) {
    const p = await person(ctx, me).catch(() => null);
    if (!p) return; // Roblox did not say
    kept = { uid: me, v: p.verified, at: Date.now() };
    void chrome.storage.local.set({ [KEY]: kept }).catch(() => {});
  }
  if (!kept.v || ctx.signal.aborted) return;
  const { enter, icon } = await import("../../../ui"), mark = h("span", { class: "rx-verified", role: "img", "aria-label": "Verified", title: "Verified", style: "display:inline-block;margin-left:4px;vertical-align:-3px;line-height:0" }, icon("M12 3.5l2.4 1.8 3-.2.8 2.9 2.4 1.7-1 2.8 1 2.8-2.4 1.7-.8 2.9-3-.2-2.4 1.8-2.4-1.8-3 .2-.8-2.9-2.4-1.7 1-2.8-1-2.8 2.4-1.7.8-2.9 3 .2zM8.8 12.2l2.2 2.2 4.2-4.4", 16));
  mark.firstElementChild!.setAttribute("style", "fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round");
  ctx.place(mark, { at: NAME, where: "last" });
  void enter(mark, { from: "scale" });
};
