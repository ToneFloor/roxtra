// Avatar pictures without the backgrounds and frames players chose. A picture's address says what is on it (…-Png-Background-ProfileFrame/150/…),
// and the address without those words is the plain picture (36 of 36 on public pictures nobody had asked for plain, 2026-12-21). So one browser rule
// sends the first to the second: no script in Roblox's page, only while a switch is on, and every other address passes as it was.
import type { Snapshot } from "../../core/worker";

const RULE = 4101; // unique among the dynamic rules
/** Never matches a plain address, so a picture is sent on once. */
export function plainPictures(background: boolean, frame: boolean): chrome.declarativeNetRequest.Rule | null {
  if (!background && !frame) return null;
  const kept = background ? "" : "(?:-Background)?", cut = background && frame ? "(?:-Background|-ProfileFrame)+" : background ? "-Background" : "-ProfileFrame", after = frame ? "" : "(?:-ProfileFrame)?";
  return {
    id: RULE, action: { type: "redirect", redirect: { regexSubstitution: "\\1\\2" } },
    condition: { regexFilter: `^(https://tr\\.rbxcdn\\.com/[0-9A-Z]+-Avatar[A-Za-z]+-[0-9A-F]+-Png${kept})${cut}(${after}/.*)$`, isUrlFilterCaseSensitive: true, initiatorDomains: ["roblox.com"], resourceTypes: ["image"] },
  };
}

let last: Promise<unknown> = Promise.resolve();
/** After every save and browser start, one after the other. The rule itself outlives both. */
export const follow = (s: Pick<Snapshot, "get">): Promise<void> => { const mine = last.then(() => put(s)); last = mine.catch(() => {}); return mine; };
async function put({ get }: Pick<Snapshot, "get">): Promise<void> {
  const rules = chrome.declarativeNetRequest, want = plainPictures(get("theme.noThumbBackground"), get("theme.noProfileFrame")), has = (await rules.getDynamicRules()).find((r) => r.id === RULE);
  if (has?.condition.regexFilter !== want?.condition.regexFilter) await rules.updateDynamicRules({ removeRuleIds: [RULE], addRules: want ? [want] : [] });
}
