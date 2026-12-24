// The masks in the extension's own storage. A page keeps its copy in localStorage, but none was open to do that when streamer mode is switched on
// from the toolbar before Roblox: first.early.ts reads this one then, before the page shows a name or a balance.
import type { Snapshot } from "../../../core/worker";
import { CACHE_KEY, maskCss } from "./css";

export async function keepMasks({ get }: Pick<Snapshot, "get">): Promise<void> {
  const css = maskCss(get);
  if (css) await chrome.storage.local.set({ [CACHE_KEY]: css }); else await chrome.storage.local.remove(CACHE_KEY);
}
