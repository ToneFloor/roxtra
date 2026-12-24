// Names on pasted links. Breaks if: one lost answer leaves a link without its name until a reload, or a link that is gone, was changed or has no name is asked for again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

test("a lost name is asked for again, but only for a link that still needs it", async (t) => {
  const page = fakePage("https://www.roblox.com/users/7/profile"), El = globalThis.HTMLElement.prototype, { matches } = El; fakeChrome();
  // what the shared fake page leaves out
  El.matches = function (sel) { return matches.call(this, sel.replace(/:not\([^)]*\)/g, "").replaceAll(" i]", "]")); };
  Object.defineProperty(El, "parentNode", { get() { return this.parentElement; } }); globalThis.getComputedStyle = () => ({});
  const m = await load(null, { stub: { ui: "export const enter = async () => {}, mask = (e) => e, pageCss = () => {};" },
    code: `export * from "./features/look/richlinks.feature"; export { createRuntime } from "./core/runtime"; export { settingsReady } from "./core/settings/store"; export { readPage } from "./core/pages";` });
  const at = (n) => `https://www.roblox.com/communities/${n}`, links = [21, 22, 23, 24, 25].map((n) => Object.assign(page.el("a", { class: "text-link", href: at(n) }, page.el("b", {}, at(n))), { href: at(n) }));
  page.body.append(...links);
  let busy = true;
  const sent = fakeRoblox((q) => busy && q.url.includes("/v2/groups") ? { status: 429 } : { json: { data: [{ id: 21, name: "Builders" }] } });
  const asked = () => sent.splice(0).filter((q) => q.url.includes("/v2/groups")).map((q) => q.url.split("=")[1]);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pass = async (ms) => { for (; ms > 0; ms -= 100) { await new Promise(setImmediate); t.mock.timers.tick(100); } };
  await m.settingsReady();
  void m.createRuntime({ rowsFor: async () => [], page: () => m.readPage(location), bring: async () => () => m }).start([["look/richlinks", m.feature.on, "*", "now", []]]);
  await pass(500); for (const a of links) page.scrollTo(a);
  await pass(10_000); assert.equal(asked()[0], "21,22,23,24,25");
  const [, , gone, moved, edited] = links, more = page.el("i", {}, "!");
  page.show(false); // no frames: the core learns that a link left only after the tab is back
  gone.remove(); moved.href = at(99); moved.setAttribute("href", at(99));
  edited.append(more); await pass(100); more.remove(); // other words and back: a question of its own, for when it is near again
  await pass(10_000); busy = false; page.show(true); await pass(100_000);
  assert.deepEqual(asked(), ["21,22"], "22 has no name: that is an answer too");
  assert.deepEqual(document.querySelectorAll(".rx-rich").map((e) => e.textContent), ["Builders"]);
});
