// The one declarativeNetRequest rule behind "server region". build.mjs writes it to rules/region.json and lists it in the manifest;
// test/unit/regionrule.test.mjs checks it. No other file may add or widen a rule.
//
// What it does: a gamejoin "join-game-instance" request that ROXTRA itself tags with `?rxdc=1` leaves with the Roblox desktop-app
// User-Agent (Guess: Roblox answers such a request like it does for the game client, i.e. with the data centre; a plain browser UA gets
// "Unable to join Game 311", checked 2026-12-16). It matches NOTHING else: not an untagged join request, not another gamejoin path,
// not another host, not another HTTP method, not a page load.

export const JOIN_URL = "https://gamejoin.roblox.com/v1/join-game-instance";
/** The query marker ROXTRA adds to its own region lookups. Roblox's own page never sends it. */
export const REGION_MARK = "rxdc=1";
/** The URL every region lookup is sent to. */
export const REGION_JOIN_URL = `${JOIN_URL}?${REGION_MARK}`;
/** Roblox desktop app's User-Agent (the Windows client's HTTP stack). Guess: the exact value Roblox expects. */
export const REGION_UA = "Roblox/WinInet";

/** RE2 (no lookahead, no backrefs) so Chrome and Firefox accept it; plain JS RegExp runs the same text in the unit test. */
export const REGION_REGEX = "^https://gamejoin\\.roblox\\.com/v1/join-game-instance\\?(?:[^#]*&)?rxdc=1(?:&[^#]*)?$";

export const REGION_RULE = {
  id: 1,
  priority: 1,
  action: { type: "modifyHeaders", requestHeaders: [{ header: "User-Agent", operation: "set", value: REGION_UA }] },
  condition: {
    regexFilter: REGION_REGEX,
    isUrlFilterCaseSensitive: true,
    requestDomains: ["gamejoin.roblox.com"],
    // only requests started from a www.roblox.com page (the server list's content script; Chrome 101+ / Firefox 113+ support
    // initiatorDomains on modifyHeaders rules): another site or extension page tagging the URL gets no Roblox-app UA
    initiatorDomains: ["www.roblox.com"],
    requestMethods: ["post"],
    resourceTypes: ["xmlhttprequest"],
  },
} as const;

/** Manifest "declarative_net_request" block (one static ruleset, on). */
export const REGION_RULESET = { id: "region", enabled: true, path: "rules/region.json" } as const;
