// Which entries are a banned person: what reveal.test.mjs does not check.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/profile/person.ts");
const old = await import("../fixtures/old-0.8.0.mjs");
test("same answers as 0.8.0", () => {
  assert.equal(m.isPlaceholderSrc("https://tr.rbxcdn.com/a?UnapprovedImage"), false, "only the path counts");
  assert.equal(m.profileId("/users/12/profiles"), null);
  assert.equal(m.isDeletedLabel("[ Deleted ]"), false, "a stand-in, not Roblox's words for a ban");
  for (const s of ["", null, "Account Deleted", "[ Deleted ]", "Bob"]) assert.equal(m.noRealName(s), old.looksDeleted({ displayName: s }), String(s));
  assert.equal(m.noRealName("Unavailable"), true, "Roblox's stand-in for a friend it won't show");
});
