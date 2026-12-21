// Which entries are a banned person. The checks of 0.8.0's reveal.test.mjs for these three helpers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/profile/person.ts");
const old = await load("", { code: `export { isPlaceholderSrc, profileId, isDeletedLabel, looksDeleted } from "../../src/shared/reveal";` });
test("same answers as 0.8.0", () => {
  const H = "87249609dae614261c1058785f217b72";
  for (const s of [null, "", "x", `https://tr.rbxcdn.com/180DAY-${H}/150/150/UnapprovedImage/Webp/noFilter`, "https://tr.rbxcdn.com/30DAY-a/150/150/UnapprovedImage/Webp/noFilter", `http://tr.rbxcdn.com/${H}`,
    `https://evil.com/${H}`, `https://rbxcdn.com.evil.com/${H}`, "https://tr.rbxcdn.com/30DAY-AvatarHeadshot-1/150/150", "https://tr.rbxcdn.com/a?UnapprovedImage", "http://[bad"]) assert.equal(m.isPlaceholderSrc(s), old.isPlaceholderSrc(s), String(s));
  for (const s of [null, "/users/12/profile", "https://www.roblox.com/de/users/12/profile?x#y", "/users/12/profiles", "/users/12/friends", "/users/profile", "/users/0/profile", "/users/9999999999999999/profile"]) assert.equal(m.profileId(s), old.profileId(s), String(s));
  for (const s of [null, "", "Account Deleted", " account  deleted ", "Account Deleted!", "[ Deleted ]", "[Content Deleted]", "Bob", "Unavailable"]) assert.equal(m.isDeletedLabel(s), old.isDeletedLabel(s), String(s));
  for (const s of ["", null, "Account Deleted", "[ Deleted ]", "Bob"]) assert.equal(m.noRealName(s), old.looksDeleted({ displayName: s }), String(s));
  assert.equal(m.noRealName("Unavailable"), true, "Roblox's stand-in for a friend it won't show");
});
