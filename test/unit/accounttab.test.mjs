import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const js = (await esbuild.build({ entryPoints: ["src/shared/accountTab.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const A = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

for (const h of ["#!/roxtra", "#!/roxtra/", "#!/roxtra?x=1", "#!/ROXTRA", "#/roxtra"]) assert.equal(A.isRoxtraHash(h), true, h);
for (const h of ["", "#", "#!/info", "#!/roxtrax", "#!/roxtra-extra", "#roxtra", "#!/my/roxtra"]) assert.equal(A.isRoxtraHash(h), false, h);
assert.equal(A.tabOfHash("#!/privacy"), "privacy");
assert.equal(A.tabOfHash("#!/parental-controls"), "parental-controls");
assert.equal(A.tabOfHash("#nope"), "");

// wrapping arrow navigation over 4 items (Settings, ROXTRA settings, Quick Sign In, ...)
assert.equal(A.nextMenuIndex(4, 0, "ArrowDown"), 1);
assert.equal(A.nextMenuIndex(4, 3, "ArrowDown"), 0, "wraps down");
assert.equal(A.nextMenuIndex(4, 0, "ArrowUp"), 3, "wraps up");
assert.equal(A.nextMenuIndex(4, -1, "ArrowDown"), 0);
assert.equal(A.nextMenuIndex(4, -1, "ArrowUp"), 3);
assert.equal(A.nextMenuIndex(4, 2, "Home"), 0);
assert.equal(A.nextMenuIndex(4, 1, "End"), 3);
assert.equal(A.nextMenuIndex(4, 1, "a"), null);
assert.equal(A.nextMenuIndex(0, -1, "ArrowDown"), null);
// the check can fail: a plain +1 without wrapping would give 4 here
assert.notEqual(A.nextMenuIndex(4, 3, "ArrowDown"), 4);
assert.equal(A.wantsRoxtraTab("?roxtra=settings"), true);
assert.equal(A.wantsRoxtraTab("?a=1&roxtra=settings"), true);
for (const q of ["", "?roxtra=other", "?roxtra", "?x=roxtra=settings"]) assert.equal(A.wantsRoxtraTab(q), false, q);
assert.equal(A.withoutRoxtraParam("?roxtra=settings"), "");
assert.equal(A.withoutRoxtraParam("?a=1&roxtra=settings&b=2"), "?a=1&b=2");
assert.equal(A.withoutRoxtraParam("?a=1"), "?a=1");
assert.equal(A.TAB_URL, "https://www.roblox.com/my/account?roxtra=settings");
// M1 (security report 2026-12-19): the in-place open is no DOM event a page script can fire. Fails before the fix (OPEN_EVENT
// "roxtra:open-settings" existed and opened the tab for any dispatchEvent).
assert.equal(A.OPEN_EVENT, undefined, "no roxtra:open-settings event any more");
let opened = 0;
assert.equal(A.openInPlace({ isTrusted: true }), false, "nothing registered: not handled (the link loads the page)");
A.setOpenHook(() => { opened++; return true; });
assert.equal(A.openInPlace({ isTrusted: false }), false, "a script-made click never opens in place"); assert.equal(opened, 0);
assert.equal(A.openInPlace({ isTrusted: true }), true); assert.equal(opened, 1);
A.setOpenHook(undefined);
console.log("accounttab: ok");
