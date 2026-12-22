// The top bar's buttons say their number to a screen reader and in the tooltip: never while streamer mode hides it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

test("the exact number leaves the label when streamer mode goes on, and comes back", async () => {
  fakePage(); fakeChrome();
  const labels = [], el = document.createElement("div");
  globalThis.__labels = labels; globalThis.__el = el;
  const m = await load("", {
    code: 'export { topBarButton } from "./features/look/nav/button.shared"; export { settingsReady } from "./core/settings/store"; export { saveSettings } from "./core/settings/write";',
    stub: {
      "ui": "const el = globalThis.__el; export const iconButton = (o) => { globalThis.__labels.push(o.label); return { el, set(p) { if (p.label !== undefined) globalThis.__labels.push(p.label); } }; }, mask = (e) => e, mount = () => ({ box: el }), pageCss = () => {}, enter = async () => {}, exit = async () => {};",
      "features/look/layout/live": "export const ICONS = '', OWN = '';",
    },
  });
  await m.settingsReady();
  const life = new AbortController(), b = m.topBarButton({ signal: life.signal, on() {}, place: () => async () => {} }, { id: "funds", label: "Community funds", icon: "" });
  b.value("R$ 1.2K", "robux", "R$ 1,234", true);
  assert.equal(labels.at(-1), "Community funds, R$ 1,234");
  await m.saveSettings({ "streamer.preset": "streaming" }); await new Promise((r) => setTimeout(r, 20));
  assert.equal(labels.at(-1), "Community funds");
  b.value("R$ 9", "robux", "R$ 9", true);
  assert.equal(labels.at(-1), "Community funds", "a number that comes later stays out too");
  await m.saveSettings({ "streamer.preset": "off" }); await new Promise((r) => setTimeout(r, 20));
  assert.equal(labels.at(-1), "Community funds, R$ 9");
  life.abort();
});
