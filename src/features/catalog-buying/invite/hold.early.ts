// A private server link: takes its code out of the address before Roblox sees it and keeps the whole link, so that we can ask first (held.feature.ts).
import type { Early } from "../../../core/types";

export const early: Early = { pages: ["game"] };
const CODE = "privateServerLinkCode", KEPT = "rx.psInvite", PASS = "rx.psAllow", SETTINGS = "roxtra.settings"; // core/settings/store.ts KEY; importing it would cost more than the rest

export function run(): void {
  const full = location.href, bare = new URL(full), code = bare.searchParams.get(CODE), show = (url: string) => history.replaceState(history.state, "", url);
  if (!code || !/^\/([a-z]{2,3}(-[a-z\d]+)*\/)?games\/\d+(\/|$)/i.test(bare.pathname)) return;
  let asked: Promise<Record<string, unknown>>;
  try {
    if (sessionStorage.getItem(PASS) === code) { sessionStorage.removeItem(PASS); return; }
    asked = chrome.storage.local.get(SETTINGS); // first: it throws when the extension is gone, and then nothing may be held
    sessionStorage.setItem(KEPT, full);
  } catch { return; }
  const release = () => { if (sessionStorage.getItem(KEPT) === full) { sessionStorage.removeItem(KEPT); show(full); } }; // taken already: we are asking
  bare.search = bare.search.slice(1).split("&").filter((p) => !new URLSearchParams(p).has(CODE)).join("&"); // by hand: searchParams would write the others anew
  try { show(bare.href); } catch { sessionStorage.removeItem(KEPT); return; }
  asked.then((got) => { if ((got[SETTINGS] as Record<string, unknown> | undefined)?.["games.psConfirm"] === false) release(); }, release);
}
