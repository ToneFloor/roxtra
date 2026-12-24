// Requests from the worker. The build puts this file wherever worker code imports "core/net", so shared code asks the same way in both places.
import { createNet, rawOf, type Life } from "../netcore";
import { account } from "./viewer";
export { ApiError, type Life, type Outcome, type ReadOptions, type WriteOptions } from "../netcore";

const TOKEN = "rx.pt.csrf"; // session storage: outlives the worker, not the browser
let token: string | undefined;
const net = createNet({
  shown: () => null, // no page: `private` answers are never kept, and write() asks Roblox who is signed in
  token: {
    get: async () => { if (token === undefined) { const t = (await chrome.storage.session.get(TOKEN))[TOKEN]; token ??= typeof t === "string" ? t : ""; } return token; },
    set: (t) => { token = t; void chrome.storage.session.set({ [TOKEN]: t }).catch(() => {}); },
  },
  awake: async () => {},
});
export const { read, write, batch, pages, download, freshViewer, sleep } = net, raw = rawOf(net);
/** Nothing was loaded again here: that is a page's question, asked by code that both share. */
export const outdated = (): boolean => false;
/** Only a page can say who it shows. Use whoIs(). */
export const viewer = (): number | null => null;
/** The signed-in user, or null: signed out or not known right now. */
export const whoIs = async (life: Life): Promise<number | null> => account(life).catch(() => null);
