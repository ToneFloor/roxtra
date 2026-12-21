// "Web Client" link in Roblox's left menu (bar.webClient, default OFF), bundled into content/bars.js. It opens Roblox's own web client
// (play.roblox.com, experimental, not rolled out to every account) on Crossroads, in a new tab. Nothing is requested until you click.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/webclientlink.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, waitFor, watchList } from "../shared/dom";
import { icon } from "../shared/icons";

export const WEBCLIENT_URL = "https://play.roblox.com/games/start?placeId=1818";
const MENU_UL = "#left-navigation-container nav>ul";

let on = false, watched: Element | null = null;

function place(ul: Element) {
  const have = ul.querySelector(":scope>li[data-rx=webclient]");
  if (!on) { have?.remove(); return; }
  if (have) return;
  const after = ul.querySelector(':scope>li:has(>a[href*="/communities"]),:scope>li:has(>a[href*="/my/groups"])');
  // Roblox's own link classes, copied from a neighbour, so it matches in both themes and in the tiny menu
  const model = (after ?? ul.querySelector(":scope>li:has(>a)"))?.querySelector(":scope>a");
  const spans = model ? [...model.querySelectorAll(":scope>span")] : [];
  const a = h("a", { class: model?.className ?? "", href: WEBCLIENT_URL, target: "_blank", rel: "noopener noreferrer", title: "Roblox's experimental web client (opens Crossroads)" },
    h("span", { class: spans[0]?.className ?? "", style: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: "24px" } }, icon("external", 20)),
    h("span", { class: spans[1]?.className ?? "" }, "Web Client"));
  const li = h("li", { class: after?.className ?? "", "data-rx": "webclient" }, a);
  after ? after.after(li) : ul.append(li);
}

export function webClientLink(enabled: boolean) {
  on = enabled;
  const ul = document.querySelector(MENU_UL);
  if (!ul) { if (on) void waitFor(MENU_UL, 20000).then((u) => { if (u) webClientLink(on); }); return; }
  place(ul);
  if (on && watched !== ul) { watched = ul; watchList(ul, () => place(ul), 150); }
}
