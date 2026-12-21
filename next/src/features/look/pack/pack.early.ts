// The user's theme pack before anything is drawn: the page file comes later, after the settings. page.feature.ts takes over from here.
import type { Early } from "../../../core";

export const early: Early = { pages: "*" };

const KEY = "roxtra.themeCss", ID = "roxtra-pack";
export function run(): void {
  void chrome.storage.local.get(KEY).then((g) => {
    const css = (g[KEY] as { css?: unknown } | undefined)?.css;
    if (typeof css !== "string" || !css || document.getElementById(ID)) return;
    const el = document.createElement("style");
    el.id = ID; el.textContent = css;
    document.documentElement.append(el);
  }, () => {}); // can't read: the page file tries again
}
