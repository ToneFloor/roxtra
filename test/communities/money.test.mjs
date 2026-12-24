// Money in the dashboard. Ported from test/unit/creator.test.mjs (earnedFromTotals, canSeeFinances) and groupextras.test.mjs (canSeeFunds), then what the
// spec calls missing: 401/403, 429 and a lost answer are three different things, none of them is "R$ 0", and a payout leaves a community.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakePage, fakeRoblox, load } from "../kit.mjs";
const m = await load("features/communities/money.ts"), g = await load("features/communities/members.ts"), l = await load("features/communities/list.ts");

test("creator income", () => {
  assert.equal(m.earned({ salesTotal: 100, groupPayoutsTotal: 50, currencyPurchasesTotal: 999, premiumStipendsTotal: 450, purchasesTotal: -30, licensingPaymentTotal: null }), 150);
  assert.equal(m.earned("x"), null, "was 0: an answer without totals is unknown (plan, decision 15)");
  assert.equal(m.earned({ purchasesTotal: -30 }), null); assert.equal(m.earned({ salesTotal: 0 }), 0, "a real 0 stays 0");
  assert.equal(m.earned({ salesTotal: 100, groupPayoutsTotal: -40 }), 100);
  assert.equal(m.spent({ purchasesTotal: -30 }), 30); assert.equal(m.spent({}), null); assert.equal(m.spent(null), null);
});

test("who may see money", () => {
  const see = (x) => !!g.parseMe(x, 1)?.money;
  assert.equal(see({ permissions: { groupEconomyPermissions: { spendGroupFunds: true } } }), true);
  assert.equal(see({ permissions: { groupEconomyPermissions: { viewGroupPayouts: true } } }), true);
  assert.equal(see({ permissions: { groupEconomyPermissions: { spendGroupFunds: false, viewGroupPayouts: false } } }), false);
  assert.equal(see({ permissions: { groupEconomyPermissions: { spendGroupFunds: false } } }), false);
  assert.equal(see({}), false); assert.equal(see(null), false);
});

test("parseGroups: owned first, de-duped, owner by id", () => {
  const got = l.ownedFirst(l.parseMine({ data: [
    { group: { id: 5, name: "Member Club", memberCount: 10, owner: { userId: 99 } }, role: { rank: 1 } }, { group: { id: 6, name: "Mine", memberCount: 20, owner: { userId: 10 } }, role: { rank: 254 } },
    { group: { id: 7, name: "Also Mine", memberCount: 30, owner: null }, role: { rank: 255 } }, { group: { id: 7, name: "dupe" }, role: { rank: 1 } },
    { group: { id: 8, name: "Admin Here", owner: { userId: 99 } }, role: { rank: 200 } }, { group: null }, "bad"] }, 10).values());
  assert.deepEqual(got.map((x) => [x.id, x.owned]), [[7, true], [6, true], [8, false], [5, false]]);
  assert.equal(got[0].members, 30);
});

test("a payout is money the community pays", () => {
  assert.equal(m.signedFor("GroupPayout", 500), -500); assert.equal(m.signedFor("GroupPayout", -500), -500);
  assert.equal(m.signedFor("Sale", 70), 70); assert.equal(m.signedFor("Purchase", -5), -5);
});

test("what the search for more communities says never claims more than it checked", () => {
  assert.equal(m.checked(25, 2, 0, 0), "2 communities added to the list.");
  assert.equal(m.checked(25, 0, 0, 35), "None of the 25 communities checked share money with your role. 35 communities not checked yet.");
  assert.equal(m.checked(3, 0, 3, 0), "3 communities couldn't be checked.", "a failed check is not a no");
  assert.match(m.checked(2, 0, 1, 0), /^None of the 1 community checked.* 1 community couldn't be checked\.$/);
});

// ── requests ──
const wait = globalThis.setTimeout;
globalThis.setTimeout = (f, ms = 0, ...a) => wait(f, ms > 10_000 ? ms : Math.min(ms, 5), ...a); // the waits before a second try, not the time limit of a request
const signedIn = async (answer) => {
  const page = fakePage("https://www.roblox.com/my/account"); page.head.append(page.el("meta", { name: "user-data", "data-userid": "10" }));
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const asked = fakeRoblox(answer);
  return { asked, api: await load("features/communities/api.ts"), life: new AbortController() };
};
test("funds: refused is null, everything else that goes wrong is an error, and 0 is 0", async () => {
  for (const [answer, want] of [[{ status: 403 }, null], [{ status: 401 }, null], [{ json: { robux: 0 } }, 0], [{ json: { robux: 1234 } }, 1234]]) {
    const { api, life } = await signedIn(() => answer);
    assert.equal(await api.funds(life, 5), want);
  }
  for (const [answer, words] of [[{ status: 429, headers: { "retry-after": "0" } }, /limiting requests/], [{ json: {} }, /Couldn't load/], ["lost", /Couldn't load/], [{ status: 500 }, /error \(500\)/]]) {
    const { api, life } = await signedIn(() => answer);
    await assert.rejects(api.funds(life, 5), (e) => { assert.match(api.sorry(e, "funds"), words); return true; });
  }
});

test("the pill: the balance as soon as it is known, who else can see it when that is known too, also after a lost answer, and the balance of now when you come back", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const [open, word, tip] of [[false, " (private)", ". Only members who may spend or pay out can see it"], [true, "", ". Everybody can see it"], [null, "", ""]]) {
    const page = fakePage(), life = new AbortController(), pass = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); }; let say;
    globalThis.__open = () => new Promise((ok, no) => { say = { ok, no }; }); globalThis.__pill = null; globalThis.__robux = 12345; let back;
    const f = await load("", { code: 'export * from "./features/communities/funds.feature"; export { again } from "./core/again";', stub: {
      "core/net": "export const viewer = () => 10;", "ui": "export const mask = (el) => el;",
      "features/communities/api": "export const membership = async () => ({ money: true }), funds = async () => { globalThis.__asked++; return globalThis.__robux; }, fundsPublic = () => globalThis.__open();",
      "features/communities/pill": "export const ROW = '', pill = (ctx, kind, text, title) => { const el = globalThis.__pill = document.createElement('a'); el.append(text); el.title = title; el.classList = { add() {} }; return { el, out() { el.gone = true; } }; };",
    } });
    void f.start({ signal: life.signal, page: { id: 5 }, again: (go) => f.again(life, "funds", go), back: (ms, run) => { back = run; } }); await pass();
    const pill = globalThis.__pill, says = () => [pill?.textContent, pill?.title];
    assert.deepEqual(says(), ["R$ 12,345", "Community balance"], "the second answer is still on its way");
    say.no(Object.assign(new Error("lost"), { status: 503 })); await pass(); t.mock.timers.tick(15_000); await pass(); say.ok(open); await pass();
    assert.deepEqual(says(), [`R$ 12,345${word}`, `Community balance${tip}`]); assert.equal(globalThis.__pill, pill, "the same pill");
    globalThis.__robux = 500; back(); await pass(); assert.deepEqual(says(), [`R$ 500${word}`, `Community balance${tip}`]); assert.ok(!pill.gone);
    globalThis.__robux = null; back(); await pass(); assert.ok(pill.gone, "your role may not see it any more");
    globalThis.__asked = 0; back(); await pass(); assert.equal(globalThis.__asked, 0, "after a no nobody asks again"); life.abort();
  }
});

test("experiences: only a refusal falls back to the public list", async () => {
  const pub = { json: { data: [{ id: 3, name: "P", rootPlace: { id: 33 }, placeVisits: 9 }], nextPageCursor: null } };
  for (const status of [401, 403, 404]) {
    const { api, life, asked } = await signedIn((q) => (q.url.includes("develop.") ? { status } : pub));
    const r = await api.owned(life, { type: "group", id: 5 });
    assert.deepEqual([r.publicOnly, r.capped, r.list.length], [true, false, 1]);
    assert.match(asked.at(-1).url, /games\.roblox\.com\/v2\/groups\/5\/games\?accessFilter=2/);
  }
  for (const answer of [{ status: 429, headers: { "retry-after": "0" } }, "lost"]) {
    const { api, life, asked } = await signedIn(() => answer);
    await assert.rejects(api.owned(life, { type: "user", id: 10 }));
    assert.ok(!asked.some((q) => q.url.includes("games.roblox.com")), "busy is not 'public only'");
  }
});

test("missing details stay unknown and cause no more requests", async () => {
  const { api, life, asked } = await signedIn((q) => (/universeIds/.test(q.url) && !/votes/.test(q.url) ? { status: 500 } : { json: { data: [] } }));
  const list = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `G${i}`, placeId: 1, active: true, created: null, updated: null, visits: null }));
  const rows = await api.stats(life, list, true);
  assert.equal(rows[0].playing, null); assert.equal(rows[0].visits, null);
  assert.equal(asked.filter((q) => q.url.includes("/favorites/count")).length, 0);
});

test("money Roblox did not give is unknown, not 0 (break: {} or null amounts shown as 'R$ 0')", async () => {
  assert.equal(m.earned({ salesTotal: null, groupPayoutsTotal: 0 }), null, "a zero beside an unreadable one"); assert.equal(m.unread({ salesTotal: null, groupPayoutsTotal: 0 }), 1); assert.equal(m.unread({ salesTotal: 5 }), 0);
  const api = await load("features/communities/api.ts"), life = { signal: new AbortController().signal };
  for (const [gid, json] of [[71, {}], [72, { itemSaleRobux: null, pendingRobux: null }]]) {
    fakeRoblox(() => ({ json }));
    await assert.rejects(api.groupRevenue(life, gid, "Month"), (e) => /No amounts/.test(`${e.message} ${e.cause?.message ?? ""}`) || assert.fail(e));
  }
  fakeRoblox(() => ({ json: { itemSaleRobux: 0, pendingRobux: 0 } }));
  assert.deepEqual(await api.groupRevenue(life, 73, "Month"), { pending: 0, lines: [], total: 0 }, "real zeros stay 0");
});
test("payouts and purchases leave, whatever sign Roblox sends (break: 300 sold and 50 paid out shown as 350)", () => {
  for (const n of [50, -50]) assert.deepEqual(m.outgoing({ itemSaleRobux: 300, groupPayoutRobux: n, purchasesTotal: n, note: "x" }), { itemSaleRobux: 300, groupPayoutRobux: -50, purchasesTotal: -50, note: "x" });
});
