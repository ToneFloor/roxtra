// The Subplaces tab. What is in it loads when it opens: subplaces.feature.ts.
import type { Feature, Start } from "../../core";
import { addTab } from "./tab.shared";

export const feature: Feature = { on: "games.subplaces", pages: ["game"], when: { appears: "#horizontal-tabs" } };
export const start: Start = async (ctx) => { await addTab(ctx, { id: "rx-subplaces", label: "Subplaces", hash: "#!/subplaces", open: () => {} }); };
