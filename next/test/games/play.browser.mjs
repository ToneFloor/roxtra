// The trailer and Quick outfits: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/play.browser.mjs (SHOTS=<folder> for pictures)
// Breaks if: the video is fetched before Play, does not play, stays after Close, covers a video of Roblox's, or starts by itself against the switch that
// stops videos; or an outfit is worn without a yes. Playing needs ffmpeg to make a file; without it that one check is skipped and says so.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openBrowser } from "../browser.mjs";
import { ids, world } from "../avatar/mocks.mjs";
import { checks, dress, gamePage, PICTURES, pictures, press, record, ROUTES, shot, until, whole } from "./page.mjs";

let film = null; const file = path.join(os.tmpdir(), `rx-film-${process.pid}.webm`);
try { execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=15", "-f", "lavfi", "-i", "sine=r=48000", "-t", "3", "-c:v", "libvpx-vp9", "-b:v", "200k", "-c:a", "libopus", "-af", "asetpts=PTS+312", "-threads", "2", file]); film = fs.readFileSync(file); fs.rmSync(file); } catch { console.log("no ffmpeg: playing is not checked"); }
const b = await openBrowser({ settings: { "games.trailer": true } }), BOX = "#game-details-carousel-container", MEDIA = "https://games.roblox.com/v2/games/7/media*", WHERE = "https://assetdelivery.roblox.com/v1/assets/batch";
const open = async (over = {}, { light = false, html = gamePage() } = {}) => {
  const p = await b.page("/games/500/x", dress(html, light), { ...ROUTES, ...PICTURES, [MEDIA]: { data: [{ assetType: "Video", videoId: 7, approved: true }] }, [WHERE]: [{ location: "https://c0.rbxcdn.com/m/master" }], ...over }); await pictures(p);
  await p.route("https://c0.rbxcdn.com/**", (r) => { const u = r.request().url(), send = (body, contentType) => r.fulfill({ body, contentType, headers: { "access-control-allow-origin": "*" } });
    return /master$/.test(u) ? send("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5\nv.m3u8\n", "text/plain") : /v\.m3u8$/.test(u) ? send("#EXTM3U\n#EXTINF:3,\ns0.webm\n", "text/plain") : send(film ?? Buffer.alloc(8), "video/webm"); });
  return p;
};
const go = (p) => p.getByRole("button", { name: "Play trailer" }), video = (p) => p.locator(".rx-trailer video");
await checks(b, {
  async "play and close"() {
    const where = record([{ location: "https://c0.rbxcdn.com/m/master" }]), p = await open({ [WHERE]: where }); await go(p).waitFor(); assert.equal(where.sent.length, 0, "no video before Play");
    await p.locator(".rx-alt-btn").waitFor(); const [a, t] = [await p.locator(".rx-alt-btn").boundingBox(), await go(p).boundingBox()]; assert.ok(a.x + a.width < t.x, "beside the ALT button, not on it"); await shot(p, "trailer-button-dark");
    await press(go(p)); await video(p).waitFor();
    if (film) { await until(() => video(p).evaluate((v) => v.currentTime > 0.3 && v.videoWidth === 640 && !v.muted).then(String), "true", "it plays, with sound"); await shot(p, "trailer-playing-dark"); }
    await press(p.locator(".rx-trailer").getByRole("button", { name: "Close" })); await until(() => video(p).count(), 0, "closed"); await go(p).waitFor();
  },
  async "nothing to play it with"() { const p = await open({ [WHERE]: [{ errors: [{ code: 403 }] }] }); await press(go(p)); await p.locator(".rx-trailer").getByText("This trailer can't be played.").waitFor(); },
  async "by itself"() {
    await b.set({ "games.trailerAutoplay": true }); let p = await open(); await video(p).waitFor(); assert.equal(await video(p).evaluate((v) => v.muted), true, "without sound");
    await b.set({ "ui.noVideoAutoplay": true }); p = await open(); await go(p).waitFor(); await p.waitForTimeout(400); assert.equal(await video(p).count(), 0, "the switch that stops videos wins"); 
    if (film) { p = await open({ [WHERE]: async () => { await new Promise((r) => setTimeout(r, 6000)); return { json: [{ location: "https://c0.rbxcdn.com/m/master" }] }; } }); await press(go(p)); await until(() => video(p).evaluate((v) => v.currentTime > 0.3 && !v.paused).then(String), "true", "pressed by you: plays, also when it loads slowly", 15_000); }
    await b.set({ "games.trailerAutoplay": false, "ui.noVideoAutoplay": false });
  },
  async "where Roblox shows a video"() { const p = await open({}, { html: gamePage().replace('<div class="carousel-item"', '<div class="carousel-video"></div><div class="carousel-item"') }); await p.locator(".rx-trailer").waitFor({ state: "attached" }); assert.equal(await go(p).isVisible(), false); },
  async "quick outfits, with everything around Play"() {
    await b.set({ "games.quickOutfits": true, "avatar.outfitPerGame": true, "servers.randomButton": true });
    await b.worker.evaluate(() => chrome.storage.local.set({ "roxtra.gameOutfits@10": { 500: { default: 2002 } } }));
    const w = world(), html = gamePage().replace('data-userid="1"', 'data-userid="10"'), p = await open({ ...w.routes(PICTURES), "https://thumbnails.roblox.com/v1/users/outfits?*": PICTURES["https://thumbnails.roblox.com/*"], "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "MorphToR6" }, "https://avatar.roblox.com/v1/users/10/avatar": { playerAvatarType: "R15" } }, { html }), start = p.getByRole("button", { name: "Quick outfits" });
    await start.waitFor(); await p.locator("#rx-gx-avnote").waitFor(); const y = (at) => at.boundingBox().then((r) => r.y), play = p.locator("#game-details-play-button-container");
    assert.ok(await y(p.locator("#rx-gx-avnote")) < await y(play) && await y(play) < await y(start), "note, Play, outfits"); assert.ok(!w.reads.includes("outfits"), "nothing before the press"); await shot(p, "play-dark");
    await press(start); const one = p.getByRole("button", { name: "Wear Beach look" }); await whole(one); await shot(p, "outfits-dark"); await one.click();
    const ask = p.getByRole("alertdialog"); await ask.getByText(/Blue Cap/).waitFor(); await whole(ask); await shot(p, "outfits-confirm-dark"); assert.equal(w.sent.length, 0, "nothing before the yes"); await ask.getByRole("button", { name: "Cancel" }).click(); await ask.waitFor({ state: "detached" }); assert.equal(w.sent.length, 0, "no: nothing");
    await one.click(); await whole(ask); await ask.getByRole("button", { name: "Wear it" }).click(); await p.getByText("You wear it now.").waitFor(); assert.equal(ids(w.worn.assets), "15,51"); assert.equal(w.sent.length, 1, "once");
    await p.locator("#rx-gx-avnote").waitFor();
    w.fail = { status: 504 }; await p.getByRole("button", { name: "Wear Old look" }).click(); await whole(ask); await ask.getByRole("button", { name: "Wear it" }).click(); await p.getByText("it may have worked").waitFor(); assert.equal(w.sent.length, 2, "never repeated");
    await p.keyboard.press("Escape"); await p.locator("dialog").waitFor({ state: "detached" }); await play.getByRole("button", { name: "Play", exact: true }).click(); await p.waitForTimeout(800); assert.equal(await p.getByText("Outfit for this game").count(), 0, "the outfit picked last counts: Play doesn't ask");
    await p.reload(); await play.getByRole("button", { name: "Play", exact: true }).waitFor(); await p.waitForTimeout(800); await play.getByRole("button", { name: "Play", exact: true }).click(); await p.getByText("Outfit for this game").waitFor(); // the next visit asks again
    if (process.env.SHOTS) { const l = await open(w.routes(PICTURES), { html, light: true }); await press(l.getByRole("button", { name: "Quick outfits" })); await whole(l.getByRole("button", { name: "Wear Beach look" })); await shot(l, "outfits-light"); }
  },
});
