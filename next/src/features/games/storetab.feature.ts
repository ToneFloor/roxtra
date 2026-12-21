// The store tools live in Roblox's own Store tab (store.feature.ts). Only where Roblox has none do they get a tab.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { addTab, tabName } from "./tab.shared";

export const feature: Feature = { on: { any: ["store.passes", "store.spent"] }, pages: ["game"], when: { appears: "#horizontal-tabs" } };

export const start: Start = async (ctx) => {
  if (!ctx.get("store.passes") && viewer() === null) return; // spending alone needs an account
  const theirs = document.getElementById("tab-store");
  if (theirs) { if (tabName(location.hash) === "store-tools") theirs.querySelector("a")?.click(); return; } // an old bookmark to our separate tab
  // the tab keeps 0.8.0's id, which saved tab orders use
  await addTab(ctx, { id: "rx-store-tools", tab: "tab-rx-store", label: "Store tools", hash: "#!/store-tools", open: () => {} });
};
