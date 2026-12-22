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

// Breaks if: Roblox sees the code before the question, or a link is lost when the setting is off or nothing can be read.
test("the code leaves the address before Roblox runs, and comes back when we don't ask", async () => {
  const { fakeChrome, later } = await import("../kit.mjs"), E = await load("features/catalog-buying/invite/hold.early.ts");
  const bare = "https://www.roblox.com/games/12/Tower?x=1", full = bare + "&privateServerLinkCode=abc";
  const visit = async (href, { settings, allow, broken, noStore } = {}) => {
    const kept = new Map(allow ? [["rx.psAllow", allow]] : []), seen = {};
    fakeChrome({ local: settings ? { "roxtra.settings": settings } : {} });
    if (broken) chrome.storage.local.get = () => Promise.reject(new Error("no"));
    if (noStore) chrome.storage.local.get = () => { throw new Error("Extension context invalidated"); };
    globalThis.location = new URL(href); globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };
    globalThis.history = { state: null, replaceState: (_s, _t, u) => { globalThis.location = new URL(u); } };
    E.run(); seen.atOnce = location.href; await later(5);
    return { ...seen, after: location.href, kept: Object.fromEntries(kept) };
  };
  assert.deepEqual(await visit(full), { atOnce: bare, after: bare, kept: { "rx.psInvite": full } });
  assert.deepEqual(await visit(full, { settings: { "games.psConfirm": false } }), { atOnce: bare, after: full, kept: {} });
  assert.deepEqual(await visit(full, { broken: true }), { atOnce: bare, after: full, kept: {} });
  assert.deepEqual(await visit(full, { noStore: true }), { atOnce: full, after: full, kept: {} });
  assert.deepEqual(await visit(full, { allow: "abc" }), { atOnce: full, after: full, kept: {} }, "our own way back works once");
  assert.equal((await visit(full, { allow: "other" })).atOnce, bare, "a pass for another link lets nothing through");
  assert.deepEqual(await visit(bare), { atOnce: bare, after: bare, kept: {} });
  assert.equal((await visit("https://www.roblox.com/de/games/12/x?privateServerLinkCode=q")).kept["rx.psInvite"], "https://www.roblox.com/de/games/12/x?privateServerLinkCode=q");
});
