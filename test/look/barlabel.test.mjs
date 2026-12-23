// The top bar's buttons say their number to a screen reader and in the tooltip: never while streamer mode hides it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

test("the exact number leaves the label when streamer mode goes on, and comes back", async () => {
  fakePage(); fakeChrome();
  globalThis.HTMLButtonElement = class {};
  const m = await load("", {
    code: 'export { topBarButton } from "./features/look/nav/button.shared"; export { settingsReady } from "./core/settings/store"; export { saveSettings } from "./core/settings/write";',
    stub: {
      "ui": "import { iconButton as real } from './ui/button'; export const iconButton = (o) => { const b = real(o); globalThis.__el = b.el; return b; }, mask = (e) => e, mount = () => ({ box: document.createElement('div') }), pageCss = () => {}, enter = async () => {}, exit = async () => {};",
      "features/look/layout/live": "export const ICONS = '', OWN = '';",
    },
  });
  await m.settingsReady();
  const life = new AbortController(), b = m.topBarButton({ signal: life.signal, on() {}, place: () => async () => {} }, { id: "funds", label: "Community funds", icon: "" });
  b.value("R$ 1.2K", "robux", "R$ 1,234", true);
  const el = globalThis.__el, said = () => { assert.equal(el.title, el.getAttribute("aria-label"), "the tooltip says the same"); return el.title; };
  el.dispatchEvent(new Event("pointerenter")); // from here on it has the browser's plain tooltip
  assert.equal(said(), "Community funds, R$ 1,234");
  await m.saveSettings({ "streamer.preset": "streaming" }); await new Promise((r) => setTimeout(r, 20));
  assert.equal(said(), "Community funds");
  b.value("R$ 9", "robux", "R$ 9", true);
  assert.equal(said(), "Community funds", "a number that comes later stays out too");
  await m.saveSettings({ "streamer.preset": "off" }); await new Promise((r) => setTimeout(r, 20));
  assert.equal(said(), "Community funds, R$ 9");
  life.abort();
});
