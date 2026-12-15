// Coexistence with RoGold (Chrome/Brave). When both are installed, features where RoGold's version is equal
// or better step aside, so the page never gets two competing panels or two redirects.
// Detection: RoGold lists pwamanifest.webmanifest as a web-accessible resource for roblox.com pages, so a content
// script can fetch it from RoGold's fixed Chrome-store extension id. No extra permission, no data leaves the browser.
// Firefox gives each extension a random per-install id, so detection is simply "not found" there.
import type { Settings } from "./settingsCore";

const ROGOLD_ID = "mafcicncghogpdpaieifglifaagndbni";
const CACHE = "rx.hasRoGold";

// The answer is cached in this script's own memory, never read back from page storage: a page script could otherwise
// write the key and switch Roxtra features off. (It is still written there as a diagnostic the tests read.)
let cached: Promise<boolean> | null = null;
function probe(): Promise<boolean> { return (cached ??= probeOnce()); }

async function probeOnce(): Promise<boolean> {
  let found = false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch(`chrome-extension://${ROGOLD_ID}/pwamanifest.webmanifest`, { signal: ctl.signal, cache: "force-cache" });
    clearTimeout(t);
    found = r.ok;
  } catch { found = false; }
  try { sessionStorage.setItem(CACHE, found ? "1" : "0"); } catch { /* ignore */ }
  return found;
}

/** True when this feature should not run because RoGold is installed and handles it (setting `coexist.rogold` = "auto"). */
export async function deferToRoGold(s: Settings): Promise<boolean> {
  if (s["coexist.rogold"] !== "auto") return false;
  return probe();
}
