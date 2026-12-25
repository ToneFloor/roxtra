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
  // as of 2026-12-24 the address of the first list has the keys for all others
  const keyed = `#EXTM3U\n#EXT-X-DEFINE:QUERYPARAM="Policy"\n#EXT-X-DEFINE:QUERYPARAM="Key-Pair-Id"\n#EXT-X-STREAM-INF:BANDWIDTH=10\n720/list.m3u8?Policy={$Policy}&Key-Pair-Id={$Key-Pair-Id}\n`;
  assert.equal(m.bestStream(keyed, "https://c0.rbxcdn.com/m/master.m3u8?Policy=a~b%2F_&Key-Pair-Id=K1"), "https://c0.rbxcdn.com/m/720/list.m3u8?Policy=a~b%2F_&Key-Pair-Id=K1");
  assert.deepEqual(JSON.parse(atob(m.fileBody(7, "Video")[0].contentRepresentationPriorityList)), [{ format: "hls", majorVersion: "1", fidelity: "main" }]);
  assert.deepEqual(m.parts(`#EXTM3U\n#EXT-X-MAP:URI="init.webm"\n#EXTINF:1,\ns0.webm\n#EXT-X-ENDLIST\n`, "https://c1.rbxcdn.com/v/high.m3u8"), ["https://c1.rbxcdn.com/v/init.webm", "https://c1.rbxcdn.com/v/s0.webm"]);
});
test("the guess about AI pictures", () => {
  // our own rule decides when it says yes; here: when it must not. A wrong claim about a creator is worse than a missed picture
  const day = "2026-12-01T10:00:00Z", p = (o) => ({ Name: "Epic castle", Created: day, Updated: day, ...o });
  for (const o of [{ Name: "" }, { Name: null }, { Updated: "2026-12-05T10:00:00Z" }, { Created: null }, { Updated: null }, { Created: "x" }]) assert.equal(m.looksMadeByAi(p(o)), false, JSON.stringify(o));
  // Breaks if: the guess never says yes, an ordinary upload's name passes, or the time gap moves.
  const from = (created, ms = 0) => m.looksMadeByAi(p({ Created: created, Updated: new Date(Date.parse(created) + ms).toISOString() }));
  assert.equal(from("2026-05-01T10:00:00Z"), true, "a clear yes");
  assert.deepEqual([from("2026-05-01T10:00:00Z", 500), from("2026-05-01T10:00:00Z", 501)], [true, false], "just inside and just outside the gap");
  assert.equal(from("2015-05-01T10:00:00Z"), true, "the year does not count");
  for (const Name of ["Asset Thumbnail", "Asset Thumbnail 3 copy", "my THUMBNAIL", "Castle Game_Image", "Game_Image_2", "#############", "#", "castle.png", "castle.JPG", "castle.jpeg", "castle.webp", "castle.bmp", "castle.tga", "castle.gif", "Image", "Images", "Icon", "Thumbnail 3", "Decal", "Untitled", "Screenshot 2", "Screenshot (2)", "Images/castle"]) assert.equal(m.looksMadeByAi(p({ Name })), false, Name);
  assert.equal(m.looksMadeByAi(p({ Name: "#1 castle" })), true, "a # in a name is not a censored name");
  assert.equal(m.looksMadeByAi(p({ Name: "Image of a castle" })), true, "only the whole name is ordinary");
  assert.deepEqual(m.pictures({ data: [{ assetType: "Video", videoId: 3 }, ...[1, 2, 3, 4, 5, 6].map((imageId) => ({ assetType: "Image", imageId }))] }), [1, 2, 3, 4, 5]);
});
