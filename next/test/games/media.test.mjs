// Breaks if: a video Roblox did not approve plays, the worst stream is picked, the first file of a stream is lost, or an ordinary upload is called AI.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/games/logic/media.ts");

test("which video", () => {
  assert.equal(m.pickTrailer({ data: [{ assetType: "Image", imageId: 1, approved: true }, { assetType: "Video", videoId: 7, approved: false }, { assetType: "YouTubeVideo", approved: true }] }), null);
  assert.deepEqual(m.pickTrailer({ data: [{ assetType: "GamePreviewVideo", videoId: 7, approved: true }] }), { id: 7, type: "GamePreviewVideo" });
  assert.throws(() => m.pickTrailer({}));
  assert.equal(m.fileOf([{ location: "https://c0.rbxcdn.com/a" }]), "https://c0.rbxcdn.com/a"); assert.throws(() => m.fileOf([{ errors: [{}] }]));
});
test("streams and their files", () => {
  const master = `#EXTM3U\r\n#EXT-X-DEFINE:NAME="RBX-BASE-URI",VALUE="https://c1.rbxcdn.com/v"\n#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=9999,BANDWIDTH=10\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900\n{$RBX-BASE-URI}/high.m3u8\n`;
  assert.equal(m.bestStream(master, "https://c0.rbxcdn.com/m/master.m3u8"), "https://c1.rbxcdn.com/v/high.m3u8");
  assert.equal(m.bestStream("#EXTM3U\n", "https://c0.rbxcdn.com/m"), null);
  assert.deepEqual(m.parts(`#EXTM3U\n#EXT-X-MAP:URI="init.webm"\n#EXTINF:1,\ns0.webm\n#EXT-X-ENDLIST\n`, "https://c1.rbxcdn.com/v/high.m3u8"), ["https://c1.rbxcdn.com/v/init.webm", "https://c1.rbxcdn.com/v/s0.webm"]);
});
test("the guess about AI pictures", () => {
  const p = (o) => ({ Name: "Epic castle", Created: "2026-05-01T10:00:00Z", Updated: "2026-05-01T10:00:00.5Z", ...o });
  assert.equal(m.looksMadeByAi(p()), true);
  for (const o of [{ Name: "Game_Image" }, { Name: "" }, { Updated: "2026-05-01T10:01:00Z" }, { Created: "2025-05-01T10:00:00Z", Updated: "2025-05-01T10:00:00Z" }, { Created: null }]) assert.equal(m.looksMadeByAi(p(o)), false, JSON.stringify(o));
  assert.deepEqual(m.pictures({ data: [{ assetType: "Video", videoId: 3 }, ...[1, 2, 3, 4, 5, 6].map((imageId) => ({ assetType: "Image", imageId }))] }), [1, 2, 3, 4, 5]);
});
