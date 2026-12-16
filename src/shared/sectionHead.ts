// One header for every ROXTRA section placed in a Roblox page (server browser, profile cards, Home cards): the ROXTRA mark,
// a title in Roblox's own section-title style (theme.ts `.rx-sec-head`), optional actions, and a settings button that opens
// ROXTRA settings already searched for this feature (background/openpage.ts; the message carries a search text, never a URL).
import { h } from "./dom";
import { icon, logoMark } from "./icons";

export function openSettings(find: string): void {
  void chrome.runtime.sendMessage({ type: "rx-open-page", page: "options", q: find }).catch(() => {});
}

/** `find` = words of the feature's setting label (what the settings search box gets). Actions sit right, before the settings button. */
export function sectionHead(title: Node | string | (Node | string)[], find: string, actions: (Node | null | undefined | false)[] = []): HTMLElement {
  const set = h("button", { type: "button", class: "rx-sec-icon", title: `Settings for ${find}`, "aria-label": `Settings for ${find}`, onclick: () => openSettings(find) }, icon("sliders", 16));
  return h("div", { class: "rx-sec-head" }, logoMark(16, "rx-sec-mark"), h("h2", null, title), h("span", { class: "rx-sec-sp" }),
    ...actions.filter((a): a is Node => !!a), set);
}
