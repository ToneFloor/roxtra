// The avatar area in the background worker: opening item pages.
import { answer, type WorkerModule } from "../../core/worker";
import { openItems } from "./messages";
export const worker: WorkerModule = {
  on: [answer(openItems, async (urls, from) => {
    for (const url of urls) await chrome.tabs.create({ url, active: false, ...(from.tab?.id !== undefined ? { openerTabId: from.tab.id } : {}) });
  })],
};
