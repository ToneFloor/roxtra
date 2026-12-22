// The Events tab. What is in it loads when it opens: events.feature.ts.
import type { Feature, Start } from "../../core";
import { addTab } from "./tab.shared";

export const feature: Feature = { on: { all: ["games.events", "games.eventsTab"] }, pages: ["game"], when: { appears: "#horizontal-tabs" } };
export const start: Start = async (ctx) => { await addTab(ctx, { id: "rx-events", label: "Events", hash: "#!/events", open: () => {} }); };
