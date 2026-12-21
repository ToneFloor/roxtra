// Port of test/unit/accounttab.test.mjs. Breaks if: the gear menu's arrow keys stop wrapping, the deep link is not recognised or not removed,
// or a script-made click opens the panel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const P = await load("features/settings-ui/public.shared.ts"), U = await load("features/settings-ui/account-url.ts");

test("the tab's address", () => {
  for (const h of ["#!/roxtra", "#!/roxtra/", "#!/roxtra?x=1", "#!/ROXTRA", "#/roxtra"]) assert.equal(U.isTabHash(h), true, h);
  for (const h of ["", "#", "#!/info", "#!/roxtrax", "#!/roxtra-extra", "#roxtra", "#!/my/roxtra"]) assert.equal(U.isTabHash(h), false, h);
  assert.equal(U.wantsTab("?roxtra=settings"), true);
  assert.equal(U.wantsTab("?a=1&roxtra=settings"), true);
  for (const q of ["", "?roxtra=other", "?roxtra", "?x=roxtra=settings"]) assert.equal(U.wantsTab(q), false, q);
  assert.equal(U.withoutTab("?roxtra=settings"), "");
  assert.equal(U.withoutTab("?a=1&roxtra=settings&b=2"), "?a=1&b=2");
  assert.equal(U.withoutTab("?a=1"), "?a=1");
  assert.equal(P.SETTINGS_TAB, "https://www.roblox.com/my/account?roxtra=settings");
});
test("arrow keys wrap", () => {
  assert.equal(P.nextMenuIndex(4, 0, "ArrowDown"), 1);
  assert.equal(P.nextMenuIndex(4, 3, "ArrowDown"), 0, "wraps down");
  assert.equal(P.nextMenuIndex(4, 0, "ArrowUp"), 3, "wraps up");
  assert.equal(P.nextMenuIndex(4, -1, "ArrowDown"), 0);
  assert.equal(P.nextMenuIndex(4, -1, "ArrowUp"), 3);
  assert.equal(P.nextMenuIndex(4, 2, "Home"), 0);
  assert.equal(P.nextMenuIndex(4, 1, "End"), 3);
  assert.equal(P.nextMenuIndex(4, 1, "a"), null);
  assert.equal(P.nextMenuIndex(0, -1, "ArrowDown"), null);
  assert.notEqual(P.nextMenuIndex(4, 3, "ArrowDown"), 4);
});
test("only a real click opens in place", () => {
  assert.equal(P.OPEN_EVENT, undefined);
  let opened = 0;
  assert.equal(P.openInPlace({ isTrusted: true }), false, "no header on the page: the link loads it");
  P.setOpenHook(() => { opened++; return true; });
  assert.equal(P.openInPlace({ isTrusted: false }), false, "a script-made click"); assert.equal(opened, 0);
  assert.equal(P.openInPlace({ isTrusted: true }), true); assert.equal(opened, 1);
  P.setOpenHook(undefined);
  assert.equal(P.openInPlace({ isTrusted: true }), false);
});
test("a name Roblox left empty is not shown as an empty name", () => {
  const names = { 7: { n: "", u: "" }, 8: { n: "Paw", u: "pawtester" }, 9: { n: "same", u: "same" }, 10: { n: "", u: "onlyuser" } };
  assert.deepEqual([7, 8, 9, 10, 11].map((id) => P.personLabel(id, names)), ["User 7", "Paw (@pawtester)", "same", "onlyuser", "User 11"]);
});
test("the note says whose data it is", () => {
  const at = (signedIn, viewing, ids = [1, 2]) => P.accountNote({ signedIn, viewing, ids, what: "playtime" });
  assert.match(at(null, 1), /Not signed in.*data saved on this computer/);
  assert.match(at(1, null, []), /No playtime/);
  assert.match(at(1, 2), /another account's playtime/);
  assert.match(at(1, 1), /Each Roblox account/);
});
