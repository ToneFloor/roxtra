// RoValra ports of 2026-12-20: profile extras (shared/profileMore.ts), game tools (shared/gameTools.ts) and the hide.* Cleanup switches
// (content/css/hide.css + global.ts). Pure logic and registry checks only; the pages are covered by test/e2e-rovalraports.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const P = await load("src/shared/profileMore.ts");
const G = await load("src/shared/gameTools.ts");
const { OPTIONS } = await load("src/shared/settings.ts");

test("parseSocialLinks: known platforms first, http(s) only, each URL once, label from target", () => {
  const links = P.parseSocialLinks({ components: { About: { socialLinks: {
    discord: { url: "https://discord.gg/abc", target: "My server" },
    youtube: { url: "https://www.youtube.com/@me", target: "" },
    evil: { url: "javascript:alert(1)", target: "x" },
    twitch: { url: "https://twitch.tv/me", target: "me" },
    dup: { url: "https://twitch.tv/me", target: "again" },
    creds: { url: "https://user:pw@example.com/", target: "c" },
    other: { url: "https://example.com/page", target: "" },
    bad: { url: "not a url" },
  } } } });
  assert.deepEqual(links.map((l) => l.type), ["youtube", "twitch", "discord", "other"]);
  assert.equal(links[0].label, "YouTube"); // empty target -> platform name
  assert.equal(links[1].label, "me");
  assert.equal(links[2].icon, "icon-regular-discord");
  assert.equal(links[3].label, "example.com"); // unknown platform -> host name, no icon
  assert.equal(links[3].icon, "");
});

test("parseSocialLinks: missing or odd shapes give no links", () => {
  for (const v of [null, {}, { components: {} }, { components: { About: {} } }, { components: { About: { socialLinks: [] } } }, "x"]) assert.deepEqual(P.parseSocialLinks(v), []);
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, { url: `https://example.com/${i}` }]));
  assert.equal(P.parseSocialLinks({ components: { About: { socialLinks: many } } }).length, 10);
});

test("parseFollowsYou reads isFollowed for that user only", () => {
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42, isFollowing: false, isFollowed: true }] }, 42), true);
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42, isFollowing: true, isFollowed: false }] }, 42), false);
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 7, isFollowed: true }] }, 42), null);
  assert.equal(P.parseFollowsYou({}, 42), null);
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42 }] }, 42), null);
});

test("parseVerification", () => {
  assert.equal(P.parseVerification({ data: [{ userId: 42, isVerified: true }] }, 42), true);
  assert.equal(P.parseVerification({ data: [{ userId: 42, isVerified: false }] }, 42), false);
  assert.equal(P.parseVerification({ data: [{ userId: 9, isVerified: true }] }, 42), null);
  assert.equal(P.parseVerification({ data: [] }, 42), null);
  assert.equal(P.parseVerification(null, 42), null);
});

test("roleNames + communityIdFromHref", () => {
  const m = P.roleNames({ data: [
    { group: { id: 1 }, role: { name: " Owner " } }, { group: { id: 2 }, role: { name: "" } }, { group: { id: -3 }, role: { name: "x" } },
    { group: { id: 1 }, role: { name: "dup" } }, { role: { name: "no group" } },
  ] });
  assert.deepEqual([...m], [[1, "Owner"]]);
  assert.equal(P.communityIdFromHref("/communities/123/My-Group"), 123);
  assert.equal(P.communityIdFromHref("https://www.roblox.com/groups/55"), 55);
  assert.equal(P.communityIdFromHref("/de/communities/9?x=1"), 9);
  assert.equal(P.communityIdFromHref("/pt-br/communities/9#a"), 9);
  assert.equal(P.communityIdFromHref("https://evil.example/communities/9"), null);
  assert.equal(P.communityIdFromHref("/communities/abc"), null);
  assert.equal(P.communityIdFromHref(null), null);
});

test("free badge quota", () => {
  assert.equal(G.parseQuota(5), 5);
  assert.equal(G.parseQuota(0), 0);
  for (const v of [-1, 1.5, "5", null, {}, 1e9]) assert.equal(G.parseQuota(v), null);
  assert.equal(G.quotaText(3), "3 left today");
});

test("canManage: only an explicit true for that universe", () => {
  assert.equal(G.canManage({ data: [{ universeId: 9, canManage: true }] }, 9), true);
  assert.equal(G.canManage({ data: [{ universeId: 9, canManage: false }] }, 9), false);
  assert.equal(G.canManage({ data: [{ universeId: 8, canManage: true }, { universeId: 9 }] }, 9), false);
  assert.equal(G.canManage({ data: [] }, 9), false);
  assert.equal(G.canManage(null, 9), false);
});

test("server action requests: restart closes old versions only, shutdown closes all", () => {
  assert.deepEqual(G.serverActionRequest("restart", 77), { url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", body: { universeId: 77, closeOldVersionsOnly: true } });
  assert.deepEqual(G.serverActionRequest("shutdown", 77).body, { universeId: 77, closeOldVersionsOnly: false });
  for (const bad of [0, -1, 1.5, NaN]) assert.throws(() => G.serverActionRequest("restart", bad));
  assert.equal(G.SERVER_ACTIONS.shutdown.danger, true);
  assert.equal(G.SERVER_ACTIONS.restart.danger, false);
});

test("usefulAlt skips empty text and the game's own name", () => {
  assert.equal(G.usefulAlt("  A castle\n at night ", "Castle Game"), "A castle at night");
  assert.equal(G.usefulAlt("Castle Game", " castle  game "), "");
  assert.equal(G.usefulAlt("", "x"), "");
  assert.equal(G.usefulAlt(null, "x"), "");
  assert.equal(G.usefulAlt("x".repeat(2000), "").length, 1000);
});

test("registry: new switches, defaults and risk flags", () => {
  const by = Object.fromEntries(OPTIONS.map((o) => [o.id, o]));
  const want = {
    "profile.socialLinks": true, "profile.followsYou": true, "profile.idVerified": true, "profile.communityRoles": true,
    "games.altText": true, "games.badgeQuota": false, "games.serverControls": false,
    "hide.playInBrowser": false, "hide.ignoreAll": false, "hide.friendCount": false, "hide.messageCount": false, "hide.appButton": false, "hide.addFriends": false,
  };
  for (const [id, def] of Object.entries(want)) assert.equal(by[id]?.default, def, id);
  assert.equal(by["games.serverControls"].risk, "acts-on-account"); // changes the experience: off by default, never turned on by presets/imports
  for (const id of Object.keys(want)) if (id !== "games.serverControls") assert.equal(by[id].risk, undefined, id + " is read-only");
});

test("every hide.* switch has a rule in content/hide.css, and the sheet hides nothing else", () => {
  const css = fs.readFileSync("src/content/css/hide.css", "utf8");
  const ids = OPTIONS.filter((o) => o.id.startsWith("hide.")).map((o) => o.id.slice(5));
  const keyed = new Set([...css.matchAll(/html\[data-rx-hide~=(\w+)\]/g)].map((m) => m[1]));
  assert.deepEqual([...keyed].sort(), ids.sort());
  // every selector list of every rule is keyed on the attribute (no rule applies while all switches are off)
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter(Boolean)) {
    for (const sel of rule.split(/,(?![^()]*\))/)) assert.match(sel.trim(), /^html\[data-rx-hide~=\w+\]/, sel);
  }
});

test("global.ts keys the sheet on the switches and imports it only while one is on", () => {
  const src = fs.readFileSync("src/content/global.ts", "utf8");
  assert.match(src, /k\.startsWith\("hide\."\)/);
  assert.match(src, /\[hide, "hide"\]/);
});
