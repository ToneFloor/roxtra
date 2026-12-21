// The private server confirm only asks about an invite for the page that is open.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { inviteFor } = await load("features/catalog-buying/invite/link.ts");
const here = { origin: "https://www.roblox.com", pathname: "/games/12/Tower" };
test("an invite kept for another page, another site or without a code is dropped", () => {
  const full = "https://www.roblox.com/games/12/Tower?privateServerLinkCode=abc&x=1";
  assert.deepEqual(inviteFor(full, here), { code: "abc", placeId: 12, href: full });
  for (const bad of [full.replace("/12/", "/13/"), full.replace("www.roblox.com", "evil.example"), "https://www.roblox.com/games/12/Tower?x=1", "", "javascript:alert(1)"]) assert.equal(inviteFor(bad, here), null, bad);
});
