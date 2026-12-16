// /my/account hook for the Creator dashboard. Tiny on purpose: the dashboard itself (content/creator-ui.js) is an ES
// module import()ed only when it is opened, by the deep link `/my/account?roxtra=creator` (Power Search, the gear menu
// item from another page) or by the gear item's in-page event. Without either, this reads nothing and fetches nothing.
import { loadSettings } from "../shared/settingsCore";
import { CREATOR_EVENT, wantsCreator } from "../shared/creator";
import { withoutRoxtraParam } from "../shared/accountTab";

type Ui = { openCreator(): Promise<void> };
let ui: Promise<Ui> | null = null;

async function open(): Promise<void> {
  const s = await loadSettings();
  if (s["creator.enabled"] === false) return;
  ui ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/creator-ui.js")) as Promise<Ui>).catch((e) => { ui = null; throw e; });
  await (await ui).openCreator();
}

// the gear item on this very page: open in place (cancelling the event tells it we handled it)
document.addEventListener(CREATOR_EVENT, (e) => { e.preventDefault(); void open().catch(() => {}); });

if (wantsCreator(location.search)) {
  // drop the parameter so a reload does not reopen it (Roblox's hash router ignores the query)
  history.replaceState(history.state, "", location.pathname + withoutRoxtraParam(location.search) + location.hash);
  void open().catch(() => {});
}
