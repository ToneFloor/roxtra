// Breaks if an answer Roblox did not give is shown as "No", or an unknown theme as one of the two.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { firstAccount, savedTheme, trustedCreator } = await load("features/accounts/info.ts");

test("said is shown, not said throws", () => {
  assert.deepEqual(firstAccount({ playerInfo: { isOriginalUser: false, originalAccountCreationTimestampMs: "1262304000000" } }), { first: false, since: 1262304000000 });
  assert.deepEqual(firstAccount({ playerInfo: { isOriginalUser: true } }), { first: true, since: null });
  assert.equal(trustedCreator({ isActionAllowed: false }), false);
  assert.equal(savedTheme({ themeType: "Dark" }), "Dark");
  for (const raw of [null, {}, { playerInfo: {} }, { errors: [] }, { isActionAllowed: "true" }, { themeType: "Classic" }]) for (const read of [firstAccount, trustedCreator, savedTheme]) assert.throws(() => read(raw));
});
