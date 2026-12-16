// Off-by-default page features ship as ES modules (web_accessible_resources) that a page bundle import()s only once their
// setting is seen on; until then they cost one settings read shared with the rest of the bundle. The module reads and
// watches the settings itself once loaded, exactly as it did as its own content script.
import { loadSettings, watchSettings, type Settings } from "../../shared/settingsCore";

/** Load `file` (an extension path like "content/watch-ui.js") when `on(settings)`; with `watch`, also when it is turned on later. */
export function lazyWhen(file: string, on: (s: Settings) => boolean, watch = false): void {
  let done = false;
  const go = (s: Settings) => {
    if (done || !on(s)) return;
    done = true;
    // fixed extension URL: nothing from the page reaches it. A failed import (extension reloaded) may be retried by the next settings change.
    (import(/* @vite-ignore */ chrome.runtime.getURL(file)) as Promise<unknown>).catch(() => { done = false; });
  };
  void loadSettings().then(go);
  if (watch) watchSettings(go);
}
