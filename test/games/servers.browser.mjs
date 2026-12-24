// Restart and shut down: node build.mjs --test && RX_OUT=dist-test node test/games/servers.browser.mjs
// Breaks if: someone who can't manage the game sees the items, a script's click counts, the dialog names what the page says instead of what
// Roblox says, anything is sent before the confirm click, another account can send it, or a lost answer is sent again.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { load } from "../kit.mjs";
import { checks, gamePage, record, ROUTES, until } from "./page.mjs";

const ACTS = (await load("features/games/logic/manage.ts")).SERVER_ACTIONS, exactly = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

const b = await openBrowser({ settings: { "games.serverControls": true } });
const SEND = "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", ME = "https://users.roblox.com/v1/users/authenticated";
const manager = { ...ROUTES, "https://apis.roblox.com/universes/v1/places/500/universe": { universeId: 7 }, "https://develop.roblox.com/v1/universes/multiget/permissions*": { data: [{ universeId: 7, canManage: true }] },
  "https://apis.roblox.com/core-content/*": { universeEligibilities: {} }, "https://badges.roblox.com/v1/universes/7/free-badges-quota": 3 };
const item = (p, name) => p.locator("li.rx-srvctl button", { hasText: name });
const yes = (p, name) => p.getByRole("button", { name, exact: true }), said = (p, what, why) => until(() => p.locator("body").evaluate(() => { const out = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { if (e.childElementCount === 0) out.push(e.textContent); if (e.shadowRoot) go(e.shadowRoot); } }; go(document); return out.join("\n"); }), what, why);
await checks(b, {
  async "not a manager"() { const p = await b.page("/games/500/x", gamePage(), { ...manager, "https://develop.roblox.com/v1/universes/multiget/permissions*": { data: [{ universeId: 7, canManage: false }] } }); await p.waitForTimeout(1500); assert.equal(await p.locator("li.rx-srvctl").count(), 0); },
  async "cancel, then shut down"() {
    const send = record({}), p = await b.page("/games/500/x", gamePage(), { ...manager, [SEND]: send }), shut = item(p, ACTS.shutdown.label); await shut.waitFor();
    await shut.evaluate((e) => e.click()); await p.waitForTimeout(500); assert.equal(await yes(p, "Cancel").count(), 0, "a script's click opens nothing");
    await shut.click(); await said(p, /Real name/, "the name comes from Roblox"); await yes(p, "Cancel").click(); await p.waitForTimeout(400); assert.equal(send.sent.length, 0, "cancelled");
    await shut.click(); await said(p, /Real name/, "asks again"); await yes(p, ACTS.shutdown.go).click(); await said(p, exactly(ACTS.shutdown.done), "done");
    assert.deepEqual(send.sent.map((s) => [s.method, JSON.parse(s.body)]), [["POST", { universeId: 7, closeOldVersionsOnly: false }]]);
  },
  async "restart asks only for old versions"() {
    const send = record({}), p = await b.page("/games/500/x", gamePage(), { ...manager, [SEND]: send }); await item(p, ACTS.restart.label).click(); await yes(p, ACTS.restart.go).click(); await until(async () => send.sent.length, 1, "sent");
    assert.deepEqual(JSON.parse(send.sent[0].body), { universeId: 7, closeOldVersionsOnly: true });
  },
  async "a busy Roblox is told at once"() { // breaks if: the press waits as long as Roblox asks and looks dead
    const send = record({}), p = await b.page("/games/500/x", gamePage(), { ...manager, [SEND]: send, "https://apis.roblox.com/universes/v1/places/500/universe": () => ({ status: 429, headers: { "retry-after": "60", "access-control-expose-headers": "retry-after" } }) }); await item(p, ACTS.shutdown.label).click();
    await said(p, /Roblox didn't answer\. Nothing was sent/, "at once"); assert.equal(send.sent.length, 0);
  },
  async "someone else signed in"() {
    const send = record({}), p = await b.page("/games/500/x", gamePage(), { ...manager, [SEND]: send, [ME]: { id: 2, name: "other" } }); await item(p, ACTS.shutdown.label).click(); await yes(p, ACTS.shutdown.go).click();
    await said(p, /Another account is logged in now\. Nothing was sent/, "refused"); assert.equal(send.sent.length, 0);
  },
  async "no answer is not sent again"() {
    const send = record(() => ({ status: 503 })), p = await b.page("/games/500/x", gamePage(), { ...manager, [SEND]: send }); await item(p, ACTS.shutdown.label).click(); await yes(p, ACTS.shutdown.go).click();
    await said(p, /Check your servers before trying again/, "unknown"); await p.waitForTimeout(1500); assert.equal(send.sent.length, 1);
    await item(p, ACTS.shutdown.label).click(); await said(p, /may have worked already/, "the next dialog warns"); await yes(p, "Cancel").click(); assert.equal(send.sent.length, 1);
  },
});
