// 0.8.0's gear part of accounttab.test.mjs, assertions unchanged. The menu itself is checked in window.browser.mjs.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const A = await load("features/accounts/gear/menu.ts");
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
