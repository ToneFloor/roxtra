// The one network rule of "Server region". The build of this area writes it to rules/region.json.
// A region lookup that ROXTRA itself marks with ?rxdc=1 leaves with the Roblox app's User-Agent, because a browser's is refused ("Unable to
// join Game 311", checked 2026-12-16). Guess: the app's is answered. It matches nothing else: not Roblox's own join request, no other
// address, site or kind of request.
export const JOIN_URL = "https://gamejoin.roblox.com/v1/join-game-instance", REGION_MARK = "rxdc=1", REGION_JOIN_URL = `${JOIN_URL}?${REGION_MARK}`, REGION_UA = "Roblox/WinInet";
/** No lookahead: Chrome and Firefox read it as RE2. */
export const REGION_REGEX = "^https://gamejoin\\.roblox\\.com/v1/join-game-instance\\?(?:[^#]*&)?rxdc=1(?:&[^#]*)?$";
export const REGION_RULE = {
  id: 1, priority: 1,
  action: { type: "modifyHeaders", requestHeaders: [{ header: "User-Agent", operation: "set", value: REGION_UA }] },
  condition: { regexFilter: REGION_REGEX, isUrlFilterCaseSensitive: true, requestDomains: ["gamejoin.roblox.com"], initiatorDomains: ["www.roblox.com"], requestMethods: ["post"], resourceTypes: ["xmlhttprequest"] },
} as const;
export const REGION_RULESET = { id: "region", enabled: true, path: "rules/region.json" } as const;
