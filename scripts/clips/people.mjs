import os from "node:os";
import path from "node:path";

/** The studio's own files: kept pages, downloads, portraits. Never in the repo. */
export const HOME = process.env.RX_CLIPS ?? path.join(os.tmpdir(), "roxtra-clips");

// The made-up player the clips are filmed with, and everybody around them. Nobody in here is real: the ids lie far beyond Roblox's own.
// `look` is one of Roblox's official characters (a bundle id); its picture stands in for the avatar.
const p = (n, display, name, look, more = {}) => ({ id: 90_000_000_000 + n, display, name, look, created: "2019-03-14T10:20:30Z", ...more });

export const ME = p(1, "Milo", "miloblocks", 125, { created: "2017-06-02T15:00:00Z" });
export const FRIENDS = [
  p(2, "Juno", "junobuilds", 358, { playing: 0 }),
  p(3, "Pixel", "pixelpea", 107, { playing: 1 }),
  p(4, "Nova", "novaplays", 372, { online: true }),
  p(5, "Theo", "theorides", 41, { playing: 2 }),
  p(6, "Ivy", "ivyonline", 369, { online: true }),
  p(7, "Finn", "finnfields", 142),
  p(8, "Remy", "remyrolls", 148),
  p(9, "Sage", "sagecodes", 136, { studio: true }),
  p(10, "Kai", "kaiquest", 352),
  p(11, "Otis", "otistower", 338),
  p(12, "Rex", "rexrolls", 327),
  p(13, "Wren", "wrenskies", 337),
];
/** Players who are not friends: traders, server players, people in a community. */
export const OTHERS = [p(21, "Marlo", "marlomakes", 357), p(22, "Tess", "tesstiles", 321), p(23, "Bo", "bobloxer", 311)];
export const EVERYBODY = [ME, ...FRIENDS, ...OTHERS];
export const person = (id) => EVERYBODY.find((x) => x.id === Number(id));
