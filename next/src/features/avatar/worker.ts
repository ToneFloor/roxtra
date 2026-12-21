// The avatar area in the background worker: opening item pages, and where an item's file is.
import { answer, ApiError, read, type WorkerModule } from "../../core/worker";
import { openItems } from "./messages";
import { isFileUrl, itemFile } from "./editor/wire";
import { isObj } from "./look/types";

/** The address of one item file, for the 3D frame. A read with the user's login, so it stays here: the frame gets only the address. */
const fileOf = (v: unknown): string | null => {
  const first: unknown = isObj(v) && Array.isArray(v["locations"]) ? v["locations"][0] : null, url = isObj(first) ? first["location"] : null;
  return isFileUrl(url) ? url : null;
};
export const worker: WorkerModule = {
  on: [answer(openItems, async (urls, from) => {
    for (const url of urls) await chrome.tabs.create({ url, active: false, ...(from.tab?.id !== undefined ? { openerTabId: from.tab.id } : {}) });
  }), answer(itemFile, async ({ id, format }) => {
    try {
      const url = await read({ signal: AbortSignal.timeout(20_000) }, `https://assetdelivery.roblox.com/v2/asset?id=${id}`, { parse: fileOf, private: true, ...(format ? { headers: { "roblox-assetformat": format } } : {}) });
      return url ? { url } : { status: 404 };
    } catch (e) { return { status: (e instanceof ApiError && e.status) || 500 }; }
  })],
};
