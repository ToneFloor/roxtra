// Before anything is drawn. One small file for both, because every page loads it.
// 1. The streamer masks of the last page, from localStorage. Then one look at the stored settings, because the streamer feature does not run
//    any more when it was switched off meanwhile. Can't read them? The masks stay.
// 2. The theme pack. The page file comes later, after the settings; page.feature.ts takes the element over from here.
import type { Early } from "../../core";

export const early: Early = { pages: "*" };

const MASKS = "rx.streamer.css", SETTINGS = "roxtra.settings", PACK = "roxtra.themeCss";
const put = (id: string, css: string | null | undefined): Element | undefined => {
  if (!css || document.getElementById(id)) return;
  const el = document.createElement("style");
  document.documentElement.append(el);
  el.id = id; el.textContent = css;
  return el;
};
export function run(): void {
  let el: Element | undefined;
  try { el = put("roxtra-streamer", localStorage.getItem(MASKS)); } catch { /* storage is blocked */ }
  chrome.storage.local.get([SETTINGS, PACK]).then((got) => {
    const g = got as Record<string, Record<string, string> | undefined>;
    put("roxtra-pack", g[PACK]?.["css"]);
    if (el && (g[SETTINGS]?.["streamer.preset"] ?? "off") === "off") { el.remove(); localStorage.removeItem(MASKS); }
  }).catch(() => {});
}
