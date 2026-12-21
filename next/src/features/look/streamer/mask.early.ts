// Before anything is drawn: the masks of the last page, from localStorage. Then one look at the stored settings, because the feature below
// does not run any more when streamer mode was switched off meanwhile. Can't read them? The masks stay.
import type { Early } from "../../../core";

export const early: Early = { pages: "*" };

const CSS = "rx.streamer.css", KEY = "roxtra.settings", ID = "roxtra-streamer";
export function run(): void {
  let css: string | null = null;
  try { css = localStorage.getItem(CSS); } catch { /* storage is blocked */ }
  if (!css) return;
  const el = document.createElement("style");
  el.id = ID; el.textContent = css;
  document.documentElement.append(el);
  void chrome.storage.local.get(KEY).then((g) => {
    const preset = (g[KEY] as Record<string, unknown> | undefined)?.["streamer.preset"] ?? "off";
    if (preset === "off") { document.getElementById(ID)?.remove(); try { localStorage.removeItem(CSS); } catch { /* blocked */ } }
  }, () => {});
}
