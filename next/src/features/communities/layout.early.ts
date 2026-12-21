// The saved layout, before Roblox draws anything. chrome.storage answers too late for the first paint, so the last layout also lies in the page's
// own storage; chrome.storage stays the truth and corrects it a moment later. Live changes are layout.feature.ts.
import type { Early } from "../../core/types";
import { groupIn, keep, kept, KEY, paint, pick } from "./layout";

export const early: Early = { pages: ["communities"] };
export function run(): void {
  const id = groupIn(location.pathname), SETTINGS = "roxtra.settings"; // core/settings/store.ts KEY; importing it would cost more than the rest
  if (!id) return;
  paint(kept(id));
  void chrome.storage.local.get([KEY, SETTINGS]).then((g) => {
    const on = (g[SETTINGS] as Record<string, unknown> | undefined)?.["groups.layout"] !== false; // on by default
    if (groupIn(location.pathname) === id) paint(on ? pick(g[KEY], id) : null);
    keep(on, g[KEY]);
  });
}
