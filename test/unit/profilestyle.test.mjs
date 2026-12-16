// ROXTRA profile style code: strict parser, generator round trip, About-text stripping, asset-id input, CDN-only URLs.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/profilestyle.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
let n = 0; const ok = (...a) => { n++; assert.ok(...a); }; const eq = (...a) => { n++; assert.deepEqual(...a); };

const B = 1234567890, B36 = B.toString(36); // "kf12oi"

// ── valid ──
eq(m.parseStyle(`hi there\n[rx1 b=${B36} c=c8161d f=ring]`), { banner: B, color: "c8161d", frame: "ring" });
eq(m.parseStyle(`[rx1 c=17703A]`), { banner: null, color: "17703a", frame: "line" }, "colour only, upper-case hex normalised, default frame");
eq(m.parseStyle(`[rx1 b=${B36}]`), { banner: B, color: null, frame: "line" });
eq(m.parseStyle(`[RX1 B=${B36.toUpperCase()} C=C8161D]`), { banner: B, color: "c8161d", frame: "line" }, "case-insensitive");
eq(m.parseStyle(`[rx1 c=c8161d z=whatever9]`), { banner: null, color: "c8161d", frame: "line" }, "unknown key ignored");
eq(m.parseStyle(`a [rx1 c=111111] b [rx1 c=222222]`)?.color, "111111", "first code wins");

// ── malformed: ignored entirely ──
for (const bad of [
  "", "no code here", "[rx1]", "[rx1 ]", "[rx2 c=c8161d]", "[rx c=c8161d]", "rx1 c=c8161d",
  "[rx1 c=c8161]", "[rx1 c=c8161dd]", "[rx1 c=gg0000]", "[rx1 c=#c8161d]",          // colour must be exactly 6 hex digits, no '#'
  "[rx1 f=ring]", "[rx1 z=1]",                                                       // needs b or c
  "[rx1 c=c8161d f=glow]", "[rx1 c=c8161d f=]",                                      // unknown frame value
  "[rx1 c=c8161d c=000000]", `[rx1 b=${B36} b=1]`,                                    // repeated key
  "[rx1 b=0 c=c8161d]", "[rx1 b=zzzzzzzzzz]", "[rx1 b=99999999999999999999]",         // id 0 / too long / huge
  "[rx1  c=c8161d]", "[rx1 c=c8161d  f=ring]", "[rx1\tc=c8161d]",                     // only single spaces
  "[rx1 c=c8161d", "[rx1 c=c8161d f=ring",                                            // unterminated
  "[rx1 b=1-2 c=c8161d]", "[rx1 b=1.5]", "[rx1 bb=1]", "[rx1 =1]", "[rx1 b]",
]) eq(m.parseStyle(bad), null, `malformed: ${JSON.stringify(bad)}`);
eq(m.parseStyle(null), null); eq(m.parseStyle(42), null); eq(m.parseStyle({}), null);
eq(m.parseStyle("x".repeat(20_000) + "[rx1 c=c8161d]"), null, "absurdly long text rejected");
eq(m.parseStyle("[rx1 " + Array.from({ length: 14 }, (_, i) => `${String.fromCharCode(103 + i)}=1`).join(" ") + " c=c8161d]"), null, "code longer than MAX_CODE rejected");

// ── injection attempts: nothing but [a-z0-9] can ever reach a value ──
for (const evil of [
  "[rx1 b=javascript:alert(1)]", "[rx1 c=c8161d b=javascript]", '[rx1 c="c8161d"]', "[rx1 c='c8161d']",
  "[rx1 c=c8161d<script>]", "[rx1 c=c8161d><img src=x onerror=alert(1)>]", "[rx1 b=https://evil.example/x.png]",
  "[rx1 c=c8161d;background:url(//evil)]", "[rx1 c=c8161d)]", "[rx1 c=red]", "[rx1 c=c8161d f=ring\" onload=\"x]",
  "[rx1 b=%2e%2e]", "[rx1 c=c8161d\u0000]", "[rx1 c=c8161d‮]", "[rx1 b=１２３]",
]) {
  const r = m.parseStyle(evil);
  ok(r === null || (r.banner === null && /^[0-9a-f]{6}$/.test(r.color ?? "") && m.FRAMES.includes(r.frame)), `injection: ${JSON.stringify(evil)} -> ${JSON.stringify(r)}`);
}
eq(m.parseStyle("[rx1 b=javascript]"), null, "javascript in base 36 is above the id cap: rejected");

// ── generator round trip ──
for (const s of [{ banner: B, color: "c8161d", frame: "ring" }, { banner: null, color: "17703a", frame: "line" }, { banner: 1, color: null, frame: "none" }, { banner: 1e13, color: "ffffff", frame: "line" }]) {
  const code = m.formatStyle(s);
  ok(code.length <= m.MAX_CODE, code);
  ok(/^\[rx1( [a-z]=[a-z0-9]+)+\]$/.test(code), `only [a-z0-9= ] in ${code}`);
  eq(m.parseStyle(`About me\n${code}`), s, `round trip ${code}`);
}
eq(m.formatStyle({ banner: B, color: "#C8161D" }), `[rx1 b=${B36} c=c8161d]`, "accepts #RRGGBB from <input type=color>");
eq(m.formatStyle({}), ""); eq(m.formatStyle({ banner: 0 }), ""); eq(m.formatStyle({ banner: 1.5 }), ""); eq(m.formatStyle({ color: "red" }), "");
eq(m.formatStyle({ color: "c8161d", frame: "glow" }), "", "unknown frame never emitted");
ok(!/[#:"'<>]/.test(m.formatStyle({ banner: 2 ** 40, color: "abcdef", frame: "ring" })), "no filter-unfriendly chars");

// ── stripping the code from About text ──
eq(m.stripStyle(`I like obbies\n\n[rx1 b=${B36} c=c8161d]`), "I like obbies");
eq(m.stripStyle(`[rx1 c=c8161d]\nhello`), "\nhello");
eq(m.stripStyle("plain text"), "plain text");
eq(m.stripStyle("a [rx1 c=111111] b [rx1 c=222222] c"), "a  b  c");
eq(m.stripStyle("keep [rx1 c=c8161d f=glow] even if malformed? no: strip any well-shaped code"), "keep  even if malformed? no: strip any well-shaped code");
ok(m.hasCode("x [rx1 c=c8161d]") && !m.hasCode("x [rx1]"));

// ── owner input -> asset id ──
eq(m.assetIdFrom("1234567"), 1234567);
eq(m.assetIdFrom("  rbxassetid://1234567 "), 1234567);
eq(m.assetIdFrom("https://www.roblox.com/library/1234567/My-Banner"), 1234567);
eq(m.assetIdFrom("https://www.roblox.com/catalog/1234567/x"), 1234567);
eq(m.assetIdFrom("https://create.roblox.com/store/asset/1234567/x"), 1234567);
eq(m.assetIdFrom("https://create.roblox.com/dashboard/creations/store/1234567/configure"), 1234567);
eq(m.assetIdFrom("https://www.roblox.com/asset/?id=1234567"), 1234567);
for (const bad of ["", "abc", "0", "-5", "12.5", "1e9", "99999999999999999", "https://evil.example/library/1234567/x", "https://roblox.com.evil.example/library/1234567",
  "javascript:alert(1)//roblox.com/library/1/", "data:text/html,1", "ftp://www.roblox.com/library/1/", "https://www.roblox.com/users/1234567/profile", null, 5])
  eq(m.assetIdFrom(bad), null, `bad input ${JSON.stringify(bad)}`);

// ── CDN-only URLs ──
eq(m.safeCdnUrl("https://tr.rbxcdn.com/180DAY-abc/768/432/Image/Png/noFilter"), "https://tr.rbxcdn.com/180DAY-abc/768/432/Image/Png/noFilter");
eq(m.safeCdnUrl("https://t3.rbxcdn.com/abc"), "https://t3.rbxcdn.com/abc");
for (const bad of [
  "http://tr.rbxcdn.com/x", "https://rbxcdn.com/x", "https://tr.rbxcdn.com.evil.example/x", "https://evilrbxcdn.com/x", "https://tr.rbxcdn.co/x",
  "https://evil.example/tr.rbxcdn.com/x", "https://evil.example/?h=.rbxcdn.com", "https://user:pw@tr.rbxcdn.com/x", "https://tr.rbxcdn.com:8443/x",
  "javascript:alert(1)//tr.rbxcdn.com", "data:image/png;base64,AAAA", "//tr.rbxcdn.com/x", "/x", "", null, 7, "https://tr.rbxcdn.com/x\")",
  "https://tr.rbxcdn.com/a'b", "https://tr.rbxcdn.com/" + "a".repeat(700), "https://www.roblox.com/x.png", "https://TR.RBXCDN.COM.evil.example/x",
]) eq(m.safeCdnUrl(bad), null, `bad url ${JSON.stringify(bad)}`);
eq(m.safeCdnUrl("https://TR.RBXCDN.COM/x"), "https://tr.rbxcdn.com/x", "host normalised to lower case by URL");

// ── thumbnails response ──
const row = (o) => ({ data: [{ targetId: 55, state: "Completed", imageUrl: "https://tr.rbxcdn.com/ok", ...o }] });
eq(m.pickThumb(row({}), 55), "https://tr.rbxcdn.com/ok");
eq(m.pickThumb(row({}), 56), null, "other id");
eq(m.pickThumb(row({ state: "Pending" }), 55), "pending");
eq(m.pickThumb(row({ state: "Blocked" }), 55), null, "moderated image never shown");
eq(m.pickThumb(row({ imageUrl: "https://evil.example/x.png" }), 55), null, "wrong host from the API is still refused");
eq(m.pickThumb(row({ imageUrl: "http://tr.rbxcdn.com/ok" }), 55), null);
eq(m.pickThumb(row({ targetId: "55" }), 55), null, "string id is not the asset");
eq(m.pickThumb(null, 55), null); eq(m.pickThumb({ data: "x" }, 55), null); eq(m.pickThumb({ data: [null, 3] }, 55), null);
ok(/^https:\/\/thumbnails\.roblox\.com\/v1\/assets\?assetIds=55&.*size=768x432&format=Png/.test(m.thumbUrl(55)));

console.log(`profilestyle: ${n} checks passed`);
