// RoValra wave 2, lane misc: pure logic of the site-wide extras (shared/sitemisc.ts) and the new settings' safety.
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const M = await load("src/shared/sitemisc.ts");
const { OPTIONS } = await load("src/shared/settings.ts");

test("safeImage: data: and Roblox hosts only, never another server", () => {
  assert.ok(M.safeImage("data:image/png;base64,AAAA"));
  assert.equal(M.safeImage(" https://tr.rbxcdn.com/a/b.png "), "https://tr.rbxcdn.com/a/b.png");
  for (const bad of ["https://example.com/a.png", "http://tr.rbxcdn.com/a.png", "https://rbxcdn.com.evil.com/a.png", "https://u:p@www.roblox.com/a", "javascript:alert(1)", "data:text/html;base64,AAAA", "", 5]) assert.equal(M.safeImage(bad), null, String(bad));
  assert.ok(!M.safeImage('https://tr.rbxcdn.com/a").png').includes('"'));
});

test("googleFamily: names and Google links; anything that could break out of CSS is refused", () => {
  assert.equal(M.googleFamily("Inter"), "Inter");
  assert.equal(M.googleFamily("https://fonts.google.com/specimen/Open+Sans?x=1"), "Open Sans");
  assert.equal(M.googleFamily("@import url('https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400&display=swap');"), "Roboto Mono");
  for (const bad of ['Inter";}body{', "a)b", "", "https://evil.com/specimen", "x".repeat(70)]) assert.equal(M.googleFamily(bad), null, bad);
  assert.match(M.fontCss("Open Sans"), /^@import url\("https:\/\/fonts\.googleapis\.com\/css2\?family=Open\+Sans&display=swap"\);/);
});

test("scrollbar and backdrop CSS: empty when off, clamped when on", () => {
  assert.equal(M.scrollbarCss({ "theme.scrollbar": "default" }), "");
  const css = M.scrollbarCss({ "theme.scrollbar": "custom", "theme.scrollbarWidth": 999, "theme.scrollbarThumb": "red;}", "theme.scrollbarTrack": "#000000" });
  assert.match(css, /width:24px/); assert.ok(!css.includes("red;}"));
  assert.equal(M.backdropCss({ "theme.background": "", "theme.logo": "https://evil.com/x.png" }), "");
  assert.match(M.backdropCss({ "theme.background": "data:image/png;base64,AAAA", "theme.backgroundBlur": 4 }), /blur\(4px\)/);
});

test("thumbnail rewrite: only thumbnails.roblox.com, GET params and POST batch bodies", () => {
  const u = "https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=1";
  assert.match(M.thumbUrl(u, true, true), /includeBackground=false&includeProfileFrame=false/);
  assert.equal(M.thumbUrl("https://users.roblox.com/v1/x", true, true), "https://users.roblox.com/v1/x");
  assert.equal(M.thumbUrl(u, false, false), u);
  assert.deepEqual(JSON.parse(M.thumbBody('[{"targetId":1}]', true, false)), [{ targetId: 1, includeBackground: false }]);
  assert.equal(M.thumbBody("not json", true, true), "not json");
});

test("richLink: only a pasted Roblox address becomes a pill", () => {
  const u = "https://www.roblox.com/de/communities/12/name";
  assert.deepEqual(M.richLink(u, u, u), { type: "group", id: 12 });
  assert.equal(M.richLink("my group", u, u), null);
  const evil = "https://roblox.com.evil.com/users/1/profile";
  assert.equal(M.richLink(evil, evil, evil), null);
  assert.equal(M.richLink("https://www.roblox.com/users/x", "https://www.roblox.com/users/x", ""), null);
});

test("presence: nothing runs without the in-page approval of this account", () => {
  assert.equal(M.wantedPresence({ "presence.offline": true, "presence.studio": true }), "offline");
  assert.equal(M.presenceStep("offline", undefined, 5), "ask");
  assert.equal(M.presenceStep("offline", { mode: "studio", uid: 5 }, 5), "ask");
  assert.equal(M.presenceStep("offline", { mode: "offline", uid: 5 }, 5), "run");
  assert.equal(M.presenceStep("offline", { mode: "offline", uid: 5 }, 6), "clear");
  assert.equal(M.presenceStep("", { mode: "offline", uid: 5 }, 5), "clear");
  assert.equal(M.presenceStep("studio", undefined, null), "none");
});

test("settings: account actions default off and marked; network-adding cosmetics default off", () => {
  const by = new Map(OPTIONS.map((o) => [o.id, o]));
  for (const id of ["presence.offline", "presence.studio", "account.themeSwitcher"]) { assert.equal(by.get(id).default, false, id); assert.equal(by.get(id).risk, "acts-on-account", id); }
  assert.equal(by.get("theme.font").default, "default");
  assert.equal(by.get("theme.scrollbar").default, "default");
  for (const id of ["home.friendsArrows", "retro.page2016", "theme.noThumbBackground", "theme.noProfileFrame"]) assert.equal(by.get(id).default, false, id);
});
