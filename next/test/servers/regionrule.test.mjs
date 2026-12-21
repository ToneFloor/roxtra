import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const R = await load("features/servers/game/regionRule.ts");
const S = await load(null, { code: ["game/model.shared", "game/region.model", "game/regionRule"].map((f) => `export * from "./features/servers/${f}";`).join("\n") });

// What Chrome would do with the rule's condition: all of regexFilter, requestDomains, requestMethods and resourceTypes must hold.
const c = R.REGION_RULE.condition;
const re = new RegExp(c.regexFilter); // case-sensitive, same as isUrlFilterCaseSensitive: true
assert.equal(c.isUrlFilterCaseSensitive, true);
const onDomain = (host, list) => list.some((d) => host === d || host.endsWith("." + d)); // DNR domain lists also match subdomains
const applies = (url, { method = "post", type = "xmlhttprequest", initiator = "https://www.roblox.com" } = {}) => {
  let host; try { host = new URL(url).hostname; } catch { return false; }
  let from; try { from = new URL(initiator).hostname; } catch { return false; }
  return re.test(url) && onDomain(host, c.requestDomains) && onDomain(from, c.initiatorDomains) && c.requestMethods.includes(method) && c.resourceTypes.includes(type);
};
const J = "https://gamejoin.roblox.com/v1/join-game-instance";

// ── it matches the tagged URL ROXTRA sends, and only that ──
assert.equal(R.REGION_JOIN_URL, J + "?rxdc=1");
assert.ok(applies(R.REGION_JOIN_URL), "the tagged lookup URL must match");
assert.ok(applies(S.REGION_JOIN_URL), "the URL the content script uses is the tagged one");
assert.ok(applies(J + "?x=1&rxdc=1"), "the marker may come after another parameter");
assert.ok(applies(J + "?rxdc=1&x=1"), "or before one");

const untagged = [
  J,                                                    // Roblox's own Play-button request
  J + "?",
  J + "?x=1",
  J + "?rxdc=0", J + "?rxdc=", J + "?rxdc=10", J + "?rxdc=1x", J + "?rxdc=11",
  J + "?xrxdc=1", J + "?a=rxdc=1", J + "?RXDC=1", J + "?rxdc%3D1",
  J + "#rxdc=1", J + "?x=1#rxdc=1",                  // a fragment is not a query
  J + "/?rxdc=1", J + "x?rxdc=1",
  "https://gamejoin.roblox.com/v1/join-game?rxdc=1",
  "https://gamejoin.roblox.com/v1/join-game-instance-extra?rxdc=1",
  "https://gamejoin.roblox.com/v1/join-private-game?rxdc=1",
  "https://gamejoin.roblox.com/v1/other?next=" + encodeURIComponent(J + "?rxdc=1"),
  "https://gamejoin.roblox.com/?u=" + J + "?rxdc=1",
  "http://gamejoin.roblox.com/v1/join-game-instance?rxdc=1",
  "https://gamejoin.roblox.com.evil.com/v1/join-game-instance?rxdc=1",
  "https://evilgamejoin.roblox.com/v1/join-game-instance?rxdc=1",
  "https://www.roblox.com/v1/join-game-instance?rxdc=1",
  "https://games.roblox.com/v1/join-game-instance?rxdc=1",
  "https://example.com/?u=https://gamejoin.roblox.com/v1/join-game-instance?rxdc=1",
  "https://www.roblox.com/games/1?rxdc=1",
  "https://www.roblox.com/games/start?placeId=1&gameInstanceId=abc&rxdc=1",
  "https://gamejoin.roblox.com/v1/join-game-instance?x=1\nrxdc=1",
];
for (const u of untagged) assert.equal(applies(u), false, "must NOT match: " + u);
// the regex alone must already be strict (the other conditions are only extra belts)
for (const u of untagged) assert.equal(re.test(u), false, "regex alone must NOT match: " + JSON.stringify(u));
// method and type are part of the condition
assert.equal(applies(R.REGION_JOIN_URL, { method: "get" }), false, "GET is not a lookup");
assert.equal(applies(R.REGION_JOIN_URL, { type: "main_frame" }), false, "page loads are never touched");
assert.equal(applies(R.REGION_JOIN_URL, { type: "script" }), false);
// initiator: only a www.roblox.com page (where the server list runs); another site, Roblox host or extension page gets nothing
assert.deepEqual(c.initiatorDomains, ["www.roblox.com"]);
for (const from of ["https://evil.com", "https://roblox.com.evil.com", "https://web.roblox.com", "https://create.roblox.com", "chrome-extension://abc", "https://wwwroblox.com"])
  assert.equal(applies(R.REGION_JOIN_URL, { initiator: from }), false, "initiator must NOT match: " + from);

// ── the rule itself: one rule, one header, nothing else ──
assert.deepEqual(Object.keys(c).sort(), ["initiatorDomains", "isUrlFilterCaseSensitive", "regexFilter", "requestDomains", "requestMethods", "resourceTypes"], "no other condition field may be added or widened");
assert.deepEqual(c.requestDomains, ["gamejoin.roblox.com"]);
assert.deepEqual(c.requestMethods, ["post"]);
assert.deepEqual(c.resourceTypes, ["xmlhttprequest"]);
assert.equal(R.REGION_RULE.action.type, "modifyHeaders");
assert.equal(R.REGION_RULE.action.requestHeaders.length, 1);
assert.deepEqual(R.REGION_RULE.action.requestHeaders[0], { header: "User-Agent", operation: "set", value: R.REGION_UA });
assert.ok(!("responseHeaders" in R.REGION_RULE.action), "response headers are never touched");
assert.ok(R.REGION_REGEX.startsWith("^") && R.REGION_REGEX.endsWith("$"), "anchored at both ends");
assert.ok(!/\(\?[=!<]|\\[1-9]/.test(R.REGION_REGEX), "RE2 has no lookaround or backreferences");
assert.equal(R.REGION_RULESET.path, "rules/region.json");

// ── nothing else in the extension widens it: the join body stays the plain probe, and every region lookup uses the tagged URL ──
assert.equal(S.JOIN_URL, J);
assert.ok(applies(S.REGION_JOIN_URL));

// ── the per-page budget for automatic lookups ──
const a = new S.AutoRegion(3, 2);
assert.equal(a.left, 3);
assert.ok(a.take() && a.take() && a.take());
assert.equal(a.take(), false, "cap reached: no fourth request");
assert.equal(a.left, 0);
const b = new S.AutoRegion(12, 3);
b.take(); b.record({ hasScript: false }); b.take(); b.record({ hasScript: false });
assert.equal(b.stopped, false);
b.take(); b.record({ hasScript: true });
assert.equal(b.stopped, false, "a location resets the run of misses");
for (let i = 0; i < 3; i++) { b.take(); b.record({ hasScript: false }); }
assert.equal(b.stopped, true, "three answers in a row without a location stop automatic lookups");
assert.equal(b.take(), false);
assert.equal(new S.AutoRegion().left, S.REGION_AUTO_CAP);
assert.ok(S.REGION_AUTO_CAP <= S.REGION_BATCH_CAP + 5, "keep the per-page cap small");

// ── Join closest: lowest ping among open servers; never a full one; null without any ping ──
const sv = (id, playing, ping, max = 35) => ({ id, playing, max, fps: 60, ping });
assert.equal(S.pickClosest([sv("far", 5, 200), sv("near", 5, 30), sv("mid", 5, 90)]).id, "near");
assert.equal(S.pickClosest([sv("full", 35, 5), sv("ok", 5, 80)]).id, "ok", "a full server is never picked");
assert.equal(S.pickClosest([sv("nop", 5, null), sv("p", 5, 120)]).id, "p", "servers without a ping are skipped");
assert.equal(S.pickClosest([sv("nop", 5, null)]), null);
assert.equal(S.pickClosest([]), null);

// the file Chrome reads is this rule, nothing more
const { readFileSync } = await import("node:fs");
assert.deepEqual(JSON.parse(readFileSync(new URL("../../src/features/servers/public/rules/region.json", import.meta.url), "utf8")), [JSON.parse(JSON.stringify(R.REGION_RULE))]);
console.log("regionrule ok");
