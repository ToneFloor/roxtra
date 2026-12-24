// Readers behind Explore, Sort and "Friended from". Breaks if: a listed experience is called hidden, a pass that is not on sale is shown, an unreadable
// answer reads as "none", or somebody gets another person's origin.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";

const X = await load("features/profile/extraParse.ts"), P = await load("features/profile/insights.shared.ts"), { placesOf } = await load("features/profile/groupSort.feature.ts"), { pieces } = await load("features/profile/pieces.ts");

test("hidden experiences: only what the profile does not list, each once", () => {
  const made = X.parsePlaces({ data: [{ universeId: 1, placeId: 10, name: "A" }, { universeId: 2, placeId: 20, name: "B" }, { universeId: 2, placeId: 21 }, { placeId: 3 }], nextPageCursor: null });
  assert.equal(made.items.length, 3); assert.equal(made.next, null);
  assert.deepEqual(X.hiddenPlaces(made.items, [{ id: 1, name: "A" }]).map((p) => p.place), [20]);
  for (const bad of [null, {}, { data: "x" }]) for (const f of [X.parsePlaces, X.parseGames, X.parseBadges]) assert.throws(() => f(bad));
});
test("passes: on sale with a price", () => {
  const got = X.parsePasses({ gamePasses: [{ id: 1, displayName: "VIP", price: 100, isForSale: true }, { id: 2, name: "Off", price: 5, isForSale: false }, { id: 3, name: "Free", price: 0, isForSale: true }, { id: 4, isForSale: true }], nextPageToken: "x" }, "G");
  assert.deepEqual(got, { items: [{ id: 1, name: "VIP", price: 100, icon: null, game: "G" }], more: true });
  assert.throws(() => X.parsePasses({}, "G"));
});
test("chat colours, as the classic chat has them", () => {
  assert.equal(X.chatColor("@Roblox"), "#da8541"); assert.equal(X.chatColor("a"), "#01a2ff"); assert.equal(X.chatColor("@"), null);
});
test("friend origin: number or name, and only the right person's", () => {
  assert.deepEqual([2, "QrCode", "3", 99, 0, "", undefined, null].map(P.originText), ["Friended from a game", "Friended from a QR code", "Friended from a profile", null, null, null, null, null]);
  const v = { userInsights: [{ targetUser: "7", profileInsights: [{ insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: 1 } }] }] };
  assert.equal(P.parseInsights(v, [7, 8]).get(7).origin, "Friended from player search"); assert.equal(P.parseInsights(v, [7, 8]).has(8), false);
});
test("sorting: places by name, Roblox's order has none", () => {
  assert.deepEqual(placesOf(["b", "c", "a"], "az"), [2, 3, 1]); assert.deepEqual(placesOf(["b", "c", "a"], "za"), [2, 1, 3]); assert.deepEqual(placesOf(["b", "b"], "az"), [1, 2]); assert.deepEqual(placesOf(["b", "a"], ""), [0, 0]);
});
test("the age row: one of its two settings flipped loads it again, the other parts stay", () => {
  let want = "band", loads = 0, cleared = 0; const update = pieces([{ on: () => want, load: () => { loads++; }, clear: () => { cleared++; } }]);
  update(); want = "bandcheck"; update(); update(); want = ""; update();
  assert.deepEqual([loads, cleared], [2, 1]);
});
