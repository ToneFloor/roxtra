// The store tools live in Roblox's own Store tab (storebar.feature.ts). Only where Roblox has none do they get a tab.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { addTab, tabName } from "./tab.shared";

export const feature: Feature = { on: { any: ["store.passes", "store.spent"] }, pages: ["game"], when: { appears: "#horizontal-tabs" } };

export const start: Start = async (ctx) => {
  const theirs = document.getElementById("tab-store"), wanted = () => ctx.get("store.passes") || viewer() !== null; // spending alone needs an account
  if (theirs) { if (wanted() && tabName(location.hash) === "store-tools") location.replace("#!/store"); return; } // an old bookmark to our separate tab. Not a click: Roblox's script may not hear one yet, but it reads the address when it starts
  // the tab keeps 0.8.0's id, which saved tab orders use
  const add = () => addTab(ctx, { id: "rx-store-tools", tab: "tab-rx-store", label: "Store tools", hash: "#!/store-tools", open: () => {} });
  let tab: ReturnType<typeof add> | null = null;
  const fit = () => { const on = wanted(); if (on) tab ??= add(); void tab?.then((t) => t?.show(wanted())); };
  ctx.watch(["store.passes"], fit); // the feature itself runs on while the other switch is on
  fit();
};
