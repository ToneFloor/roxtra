// "Opening Roblox…" notice: the detail line says only what the caller knows, Streamer Mode hides friend names, thumbnails only from the page.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const m = await load("src/shared/launchNotice.ts");
const st = await load("src/shared/streamer.ts");
const ld = await load("src/shared/launch.ts");

const line = (l, hide = false) => m.launchLine(l, hide);
// automatic matchmaking never names a place or a person, whatever the caller passes
assert.equal(line({ kind: "auto", names: ["Maya"], region: "Frankfurt, Germany" }), "Automatic server");
// an explicitly picked server
assert.equal(line({ kind: "server" }), "Selected server");
assert.equal(line({ kind: "server", names: [], region: "" }), "Selected server");
assert.equal(line({ kind: "server", region: " Frankfurt,\n Germany " }), "Selected server · Frankfurt, Germany");
assert.equal(line({ kind: "server", names: ["Maya Chen"] }), "Server with Maya Chen");
assert.equal(line({ kind: "server", names: ["A", "B"], region: "Paris, France" }), "Server with A, B · Paris, France");
assert.equal(line({ kind: "server", names: ["A", "B", "C", "D"] }), "Server with A, B +2");
assert.equal(line({ kind: "server", names: ["", "  "] }), "Selected server", "blank names are no friend");
// Streamer Mode: no names, only that a friend is there
assert.equal(line({ kind: "server", names: ["Maya Chen"] }, true), "Server with a friend");
assert.equal(line({ kind: "server", names: ["A", "B"], region: "Paris, France" }, true), "Server with friends · Paris, France");
// Queue to join: the profile's friend, named only when known and allowed
assert.equal(line({ kind: "friend", names: ["Maya Chen"] }), "Joining Maya Chen");
assert.equal(line({ kind: "friend", names: [] }), "Joining your friend");
assert.equal(line({ kind: "friend", names: ["Maya Chen"] }, true), "Joining your friend");

// namesHidden follows streamer.ts exactly for the "friends" part
for (const preset of [undefined, "off", "streaming", "recording", "custom", "bogus"])
  for (const on of [undefined, false, true]) {
    const s = { "streamer.preset": preset, [st.partKey("friends")]: on };
    assert.equal(m.namesHidden(s), st.enabledParts(s).includes("friends"), JSON.stringify(s));
  }

// thumbnails: only an image the page already loaded from Roblox's CDN
const img = (src, o = {}) => ({ complete: true, naturalWidth: 150, currentSrc: src, src, ...o });
assert.equal(ld.shownThumb(img("https://tr.rbxcdn.com/abc/150/150/Image/Webp")), "https://tr.rbxcdn.com/abc/150/150/Image/Webp");
assert.equal(ld.shownThumb(img("https://tr.rbxcdn.com/abc", { complete: false })), "", "not loaded yet: would be a new request");
assert.equal(ld.shownThumb(img("https://tr.rbxcdn.com/abc", { naturalWidth: 0 })), "", "broken image");
for (const bad of ["http://tr.rbxcdn.com/a", "data:image/png;base64,AA", "https://evil.example/tr.rbxcdn.com/a", "https://tr.rbxcdn.com.evil.example/a", ""])
  assert.equal(ld.shownThumb(img(bad)), "", bad);
assert.equal(ld.shownThumb(null), "");
console.log("launchnotice ok");
