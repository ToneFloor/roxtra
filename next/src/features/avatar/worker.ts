// The avatar area in the background worker: opening item pages, and the full editor's requests.
import { answer, type WorkerModule } from "../../core/worker";
import { editorWorker } from "./editor/worker";
import { openItems } from "./messages";
export const worker: readonly WorkerModule[] = [{
  on: [answer(openItems, async (urls, from) => {
    for (const url of urls) await chrome.tabs.create({ url, active: false, ...(from.tab?.id !== undefined ? { openerTabId: from.tab.id } : {}) });
  })],
}, editorWorker];
