// Banned header portrait (content/bannedPanel.ts portraitInto): the initial stays until a real rebuilt picture has loaded.
// Slow, failed (null), and broken (image error) pictures never replace it. DOM and network are stubbed.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const STUBS = {
  dom: "export const h = (tag, attrs = {}, ...kids) => { const e = { tag, attrs, kids }; if (tag === 'img') globalThis.lastImg = e; return e; }; export const injectStyle = () => {};",
  api: "export const getCatalogDetails = 0, getFriends = 0, getUsersByIds = 0, rbx = 0, thumb = 0;",
  avatarView: "export const groupAssets = 0, itemTile = 0;",
  icons: "export const icon = 0;",
  revealApi: "export const revealImage = (uid) => globalThis.reveal(uid);",
  revealDom: "export const REVEAL_CSS = '';",
};
const out = await esbuild.build({
  entryPoints: ["src/content/bannedPanel.ts"], bundle: true, format: "esm", write: false, logLevel: "silent",
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /shared\/(dom|api|avatarView|icons|revealApi|revealDom)$/ }, (a) => ({ path: a.path.split("/").pop(), namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
  } }],
});
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const tick = () => new Promise((r) => setTimeout(r, 0));
const slot = () => { const s = { cls: new Set(), kids: ["F"], classList: { add: (c) => s.cls.add(c) }, replaceChildren: (...k) => { s.kids = k; } }; return s; };

// no picture (logged out, blocked, render failed, rate limited): the initial stays, no img is made
{
  const s = slot(); const asked = [];
  globalThis.reveal = async (uid) => { asked.push(uid); return null; };
  m.portraitInto(s, 42); await tick();
  assert.deepEqual([asked, s.kids, [...s.cls]], [[42], ["F"], []]);
}
// a picture: nothing changes while it loads (slow) or if it fails to load; swapped in, full opacity class, only after onload
{
  globalThis.reveal = async () => "https://tr.rbxcdn.com/portrait.png";
  const slow = slot(); m.portraitInto(slow, 7); await tick();
  assert.deepEqual([slow.kids, [...slow.cls]], [["F"], []], "slow: initial still shown");
  const broken = slot(); m.portraitInto(broken, 7); await tick();
  assert.deepEqual([broken.kids, [...broken.cls]], [["F"], []], "never loaded (404): initial still shown");
  const ok = slot();
  m.portraitInto(ok, 7); await tick();
  const img = globalThis.lastImg; // the img made for `ok`; firing its onload = the picture finished loading
  assert.ok(img, "an img was made");
  assert.equal(img.src, "https://tr.rbxcdn.com/portrait.png");
  assert.ok(img.attrs.class.split(" ").includes("rx-rv-img"), "friend-card crop class");
  assert.equal(img.attrs.alt, "");
  img.attrs.onload();
  assert.deepEqual([ok.kids, [...ok.cls]], [[img], ["rx-ph-pic"]], "loaded: the photo replaces the initial");
}
console.log("bannedportrait: ok");
