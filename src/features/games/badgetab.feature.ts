// The badge list in a tab of its own. It stays where Roblox drew it: the tab shows About with everything else hidden.
import type { Feature, Start } from "../../core";
import { addTab } from "./tab.shared";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeTab"] }, pages: ["game"], when: { appears: ".game-badges-list .badge-row" } };

export const start: Start = async (ctx) => {
  const ABOUT = "html[data-rx-btab] .rbx-tab-content>#about", KEEP = ":not(.game-badges-list,#rx-hb)";
  ctx.style(`html:not([data-rx-btab]) #about :is(.game-badges-list,#rx-hb){display:none!important}
${ABOUT}{display:block!important}${ABOUT} .game-about-tab-container>${KEEP},${ABOUT}>[data-rx-slot]{display:none!important}`);
  const root = document.documentElement, off = () => root.removeAttribute("data-rx-btab");
  ctx.undo(off);
  await addTab(ctx, { id: "rx-badges", label: "Badges", hash: "#!/badges", open: () => root.setAttribute("data-rx-btab", ""), close: off });
};
