// Breaks if: words a person chose are replaced, a link that lies about its target gets a trusted-looking name, or a private server invite is hidden.
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
fakeChrome(); fakePage();
const { nameOf, pasted } = await load("features/look/richlink.ts");
const u = "https://www.roblox.com/de/communities/12/some-name";
assert.deepEqual([pasted(u, u)?.kind, pasted(u, u)?.id, pasted(u, u)?.url], ["group", 12, "https://www.roblox.com/communities/12"]);
assert.equal(pasted(" www.roblox.com/users/5/profile ", "https://www.roblox.com/users/5/profile")?.id, 5);
for (const [shown, href] of [["my group", u], ["https://www.roblox.com/users/5/profile", "https://www.roblox.com/users/6/profile"], ["https://www.roblox.com/users/5/profile", "https://evil.com/users/5/profile"],
  ["https://roblox.com.evil.com/users/1/profile", "https://roblox.com.evil.com/users/1/profile"], ["https://www.roblox.com/users/5/profile is me", "https://www.roblox.com/users/5/profile"], ["", u], ["https://www.roblox.com/home", "https://www.roblox.com/home"],
  ["http://www.roblox.com/users/5/profile", "http://www.roblox.com/users/5/profile"], ["https://devforum.roblox.com/t/credits/1", "https://devforum.roblox.com/t/credits/1"],
  ["https://www.roblox.com/games/1/x?privateServerLinkCode=9", "https://www.roblox.com/games/1/x?privateServerLinkCode=9"]]) assert.equal(pasted(shown, href), null, `${shown} -> ${href}`);

// Breaks if: many links become many requests, a game is looked up by its place id, or a missing answer turns into a name.
const sent = fakeRoblox((q) => {
  if (q.url.includes("multiget-place-details")) return { json: [{ placeId: 11, universeId: 111, name: "x" }] };
  if (q.url.includes("/v1/games?")) return { json: { data: [{ id: 111, name: "Tower" }] } };
  if (q.url.includes("/v2/groups")) return { json: { data: [{ id: 12, name: "Builders" }, { id: 13, name: "" }] } };
  return { status: 404 };
});
const life = { signal: new AbortController().signal }, ask = (kind, id) => nameOf(life, { kind, id, url: "" });
const got = await Promise.all([ask("game", 11), ask("game", 22), ask("group", 12), ask("group", 13), ask("badge", 5)]);
assert.deepEqual(got[0], { name: "Tower", picture: "games/icons", pictureId: 111 });
assert.deepEqual(got[2], { name: "Builders", picture: "groups/icons", pictureId: 12, part: "groups" });
assert.deepEqual([got[1], got[3], got[4]], [null, null, null]);
assert.equal((sent.calls ?? sent).length, 3);
console.log("richlink: ok");
