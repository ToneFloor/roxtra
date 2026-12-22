// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-2.js:21530-21600
// (private server link code taken out of the address before Roblox launches it).
// Roblox starts a ?privateServerLinkCode= link by itself. Before its scripts run, the code leaves the address and waits for our question
// (held.feature.ts). The setting can't be read yet: off, or unreadable, puts the address back a moment later.
import type { Early } from "../../../core/types";

export const early: Early = { pages: ["game"] };
const CODE = "privateServerLinkCode", INVITE = "rx.psInvite", ALLOW = "rx.psAllow", KEY = "roxtra.settings";
export function run(): void {
  const u = new URL(location.href), code = u.searchParams.get(CODE);
  if (!code || !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/\d+/i.test(u.pathname)) return;
  try {
    if (sessionStorage.getItem(ALLOW) === code) { sessionStorage.removeItem(ALLOW); return; } // our own way back after Join
    const settings = chrome.storage.local.get(KEY), full = u.href; // no extension any more: this throws, and nothing is held
    sessionStorage.setItem(INVITE, full);
    u.searchParams.delete(CODE);
    history.replaceState(history.state, "", u.href);
    const back = () => { if (sessionStorage.getItem(INVITE) === full) { sessionStorage.removeItem(INVITE); history.replaceState(history.state, "", full); } };
    void settings.then((g) => { if ((g[KEY] as Record<string, unknown> | undefined)?.["games.psConfirm"] === false) back(); }, back);
  } catch { /* storage is blocked: the link works as Roblox made it */ }
}
