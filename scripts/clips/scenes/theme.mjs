// Clips for "Look & layout": theme, pages and lists, retro, motion. What a scene can do: ../studio.mjs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { answer, GAMES, hours } from "../answers.mjs";
import { EVERYBODY, HOME, ME } from "../people.mjs";
import { download } from "../studio.mjs";

/** Nearly the whole window: menu, top bar and the first rows. */
const ALL = { x: 0, y: 0, width: 1300, height: 812 }, FULL = { page: "/home", see: ALL, wide: 1300 };
/** Every picture on the screen is there. */
const ready = (s) => s.page.waitForFunction(() => { const on = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 20 && r.bottom > 0 && r.top < innerHeight; }); return on.length > 8 && on.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 15_000 }).then(() => s.wait(1200));
/** One value after the other, each with its name. */
const each = (key, list, ms = 1000) => async (s) => { await s.wait(900); for (const [value, name] of list) { await s.set({ [key]: value }); await s.label(name, true); await s.wait(ms); } };
/** A small picture of our own as the setting takes it. */
const drawnFile = (name, args) => { const f = path.join(HOME, name); if (!fs.existsSync(f)) execFileSync("ffmpeg", ["-v", "error", "-y", ...args, "-frames:v", "1", f]); return f; };
const drawn = (name, args) => `data:image/${name.endsWith("png") ? "png" : "jpeg"};base64,${fs.readFileSync(drawnFile(name, args), "base64")}`;
// evening sky, a sun, three rows of hills and a line of pointed trees: sharp edges, so blur shows
const hill = (y, a, w, p) => `gt(Y,${y}+${a}*sin(X/${w}+${p})+${a / 3}*sin(X/${w / 2.7}))`;
const mix = (sky, sun, far, mid, near) => `if(gt(Y,560+2.6*abs(mod(X,84)-42)+30*sin(floor(X/84)*2)),${near},if(${hill(600, 50, 210, 3)},${mid},if(${hill(500, 60, 260, 0)},${far},if(lt(hypot(X-330,Y-230),62),${sun},${sky}))))`;
const LAND = () => drawn("theme-trees.jpg", ["-f", "lavfi", "-i", "color=black:s=1440x900", "-vf", `format=rgb24,geq=r='${mix("60+Y*0.33", 255, 120, 70, 18)}':g='${mix("50+Y*0.16", 214, 72, 48, 16)}':b='${mix("120+Y*0.02", 150, 128, 96, 40)}'`, "-q:v", "4"]);

const GAME = { page: "/games/6516141723/DOORS", answers: { "https://games.roblox.com/v1/games/multiget-playability-status*": [{ playabilityStatus: "Playable", isPlayable: true, universeId: 2440500124 }] } };
/** Our people with a background and a frame of their own (drawn here), behind addresses like Roblox's: the words in them say what is on the picture. */
const BACKS = [["#ff7eb6", "#7a3cff"], ["#3ad0ff", "#1546c9"], ["#ffd35c", "#ff6a3d"], ["#6ff0a8", "#0f7d6b"], ["#c9a6ff", "#3b2a80"]], RINGS = ["#ffd84a", "#ff4f6d", "#7dffea", "#ffffff", "#ff9b2e"];
const face = (look, i, back, ring) => fs.readFileSync(drawnFile(`theme-face-${look}-${+back}${+ring}.png`, ["-f", "lavfi", "-i", back ? `gradients=s=300x300:c0=${BACKS[i % 5][0]}:c1=${BACKS[i % 5][1]}:x0=0:y0=0:x1=300:y1=300` : "color=black@0:s=300x300,format=rgba", "-i", path.join(HOME, "people", `${look}-head.png`), "-f", "lavfi", "-i", `color=${ring ? RINGS[i % 5] : "black"}:s=300x300,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${ring ? "if(between(hypot(X-150,Y-150)+5*sin(12*atan2(Y-150,X-150)),128,146),255,0)" : "0"}'`, "-filter_complex", "[0]format=rgba[b];[b][1]overlay=format=auto[x];[x][2]overlay=format=auto"]));
const faceUrl = (p) => `https://tr.rbxcdn.com/30DAY-AvatarHeadshot-C11F${String(p.look).padStart(28, "0")}-Png-Background-ProfileFrame/150/150/AvatarHeadshot/Webp/noFilter`;
/** A real save tells the background part, writing the storage does not: the test build has a way to say it. */
const saved = async (s) => { await s.worker.evaluate(() => self.__rxPing(["roxtra.settings"])); for (let i = 0; i < 20 && !(await s.worker.evaluate(() => chrome.declarativeNetRequest.getDynamicRules())).length; i++) await s.wait(50); };
const FACES = {
  page: "/home", see: ".friends-carousel-list-container", wide: 640, at: [0, 0.3],
  answers: { "https://thumbnails.roblox.com/v1/batch": async ({ url, method, body }) => { const a = await answer({ url, method, body, download }), asked = JSON.parse(body); return { data: a.data.map((x) => { const p = asked.find((q) => q.requestId === x.requestId)?.type === "AvatarHeadShot" && EVERYBODY.find((e) => e.id === x.targetId); return p ? { ...x, imageUrl: faceUrl(p) } : x; }) }; } },
  async before(s) {
    await s.worker.evaluate(() => self.__rxPing(["roxtra.settings"])); // no rule left from the clip before
    await s.page.route(/^https:\/\/tr\.rbxcdn\.com\/30DAY-AvatarHeadshot-C11F/, (r) => { const [, look, kind] = /C11F0*(\d+)-Png([^/]*)/.exec(r.request().url()); return r.fulfill({ contentType: "image/png", headers: { "cache-control": "no-store" }, body: face(look, EVERYBODY.findIndex((p) => p.look === Number(look)), kind.includes("Background"), kind.includes("Frame")) }); });
    await s.page.reload(); await ready(s);
  },
  async play(s) {
    await s.wait(1200); await s.on(); await saved(s);
    // the switch works on the next pictures the browser loads: load them again instead of the whole page
    await s.page.evaluate(() => { for (const i of document.querySelectorAll('img[src*="-AvatarHeadshot-C11F"]')) i.src = `${i.src}?`; });
    await s.wait(2200);
  },
};
/** The same on a big window (1980 pixels wide), where Roblox leaves room beside the page. */
const BIG = { ...GAME, css: "body{zoom:.72;pointer-events:none}", see: { x: 0, y: 0, width: 1300, height: 812 }, wide: 1300, pointer: false };
/** Closer: a narrower page, so the picture behind it is what you see first. */
const BEHIND = { ...BIG, see: { x: 196, y: 28, width: 900, height: 562 }, wide: 900 }, NARROW = { "layout.width": 80 };
/** Small new games that never got a picture: Roblox gives them one of its own. */
const NEW_GAMES = ["Milo's First Obby", "Juno's Little Cafe", "Untitled Tycoon", "Raft Test", "Pixel's Garden", "Moon Base (WIP)"];
const NO_ICON = {
  "https://apis.roblox.com/discovery-api/omni-recommendation": async ({ url, method, body }) => { const a = await answer({ url, method, body, download }); NEW_GAMES.forEach((name, i) => Object.assign(a.contentMetadata.Game[GAMES[i]], { name, playerCount: i * 3 % 7, totalUpVotes: 9 - i, totalDownVotes: 1 })); return a; },
  "https://thumbnails.roblox.com/v1/batch": async ({ url, method, body }) => { const a = await answer({ url, method, body, download }); return { data: a.data.map((x) => { const i = GAMES.indexOf(x.targetId); return i >= 0 && i < 6 ? { ...x, imageUrl: `https://tr.rbxcdn.com/180DAY-${[1, 5].includes(i + 1) ? "88edbd4c22e4a1b7ef17bb94d78ebde1" : "26de3a6f3be928df6691f27dc32575c9"}/150/150/GameIcon${i + 1}/Webp/noFilter` } : x; }) }; },
};
const light = (s) => s.page.evaluate(() => { for (const e of document.querySelectorAll(".dark-theme")) e.classList.replace("dark-theme", "light-theme"); });
/** Four weeks of play, for the Playtime page. */
const PLAYED = () => {
  const day = (n) => new Date(Date.now() - n * 86_400_000).toLocaleDateString("sv", { timeZone: "America/New_York" }), months = {}, recent = [];
  for (let n = 0; n < 28; n++) if (n % 5 !== 3) (months[`rx.pt.m.${day(n).slice(0, 7)}@${ME.id}`] ??= {})[day(n)] = Object.fromEntries(GAMES.slice(0, 5).map((u, i) => [u, (n * 37 + i * 53) % 90]).filter(([, m]) => m > 15));
  for (let i = 0; i < 5; i++) { const e = Date.parse(hours(i * 26 + 3)), n = 25 + (i * 31) % 70; recent.push({ u: String(GAMES[i]), rp: 0, p: 0, s: e - n * 60_000, e, n }); }
  return { ...months, [`rx.pt.recent@${ME.id}`]: recent, "rx.pt.meta": { status: "idle", statusAt: Date.now() } };
};
const sessions = async (s) => { await s.page.getByRole("tab", { name: "Recent sessions" }).click(); await s.page.locator(".pt-rec").nth(4).waitFor(); await s.page.evaluate(() => scrollTo({ top: 9999, behavior: "instant" })); };
const own = async (s, file) => { await s.page.goto(`chrome-extension://${new URL(s.worker.url()).host}/options/${file}`); };

/** At the end of the page the bar's upper end is in the middle of the screen: its corners and the track above it are to be seen. */
const END = { see: { x: 1240, y: 205, width: 200, height: 125 }, async before(s) { await ready(s); await s.page.evaluate(() => scrollTo(0, 1e6)); await s.wait(900); } };
const BAR = { page: "/home", screen: { bars: true }, see: { x: 1160, y: 0, width: 280, height: 175 }, wide: 560, before: ready }, CUSTOM = { ...BAR, off: false, settings: { "theme.scrollbar": "custom", "theme.scrollbarThumb": "#ff5c8a", "theme.scrollbarTrack": "#2a2233", "theme.scrollbarWidth": 16, "theme.scrollbarRadius": 8 } };
const LOGO = () => drawn("theme-logo.png", ["-f", "lavfi", "-i", "color=black@0:s=590x150,format=rgba", "-vf", "drawtext=fontfile='C\\:/Windows/Fonts/ariblk.ttf':text='MILO!':fontsize=150:fontcolor=#ffc93c:x=(w-tw)/2:y=(h-th)/2"]);

/** One browser films many scenes, and a setting stays: each starts from these. */
const PLAIN = { "theme.amoled": false, "look.style": "off", "look.accent": "red", "look.menu": "side", "look.hero": false, "theme.accentOn": false, "theme.background": "", "theme.backgroundDim": 30, "theme.backgroundBlur": 0, "theme.font": "default", "theme.googleFont": "", "theme.roundness": "default", "theme.scrollbar": "default", "theme.logo": "", "theme.noThumbBackground": false, "theme.noProfileFrame": false, "ui.classicPlaceIcons": false, "layout.width": 100, "list.cardSize": "", "ui.dateFormat": "language", "ui.siteFixes": true, "retro.page2016": false, "retro.header": false, "retro.flat": false, "retro.compact": false, "ui.smoothMotion": false, "perf.reduceMotion": false, "perf.lighter": false };
const scenes = {
  "theme.amoled": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, before: ready, async play(s) { await s.wait(1200); await s.on(); await s.wait(2000); } },
  "look.style": { ...FULL, crf: 45, offPatch: { "look.style": "off" }, before: ready, play: each("look.style", [["stage", "Stage"], ["ember", "Ember"], ["black", "True black"], ["daylight", "Daylight"], ["block", "Block"]], 1000) },
  "look.accent": { page: "/charts", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, settings: { "look.style": "stage" }, off: false, before: ready, play: each("look.accent", [["red", "Red"], ["orange", "Orange"], ["gold", "Gold"], ["green", "Green"], ["pink", "Pink"]], 900) },
  "look.menu": { ...FULL, settings: { "look.style": "stage", "look.menu": "side" }, off: false, before: ready, async play(s) { await s.label("Side", false); await s.wait(1300); await s.set({ "look.menu": "top" }); await s.label("Top", true); await s.wait(2000); } },
  "look.hero": { ...FULL, settings: { "look.style": "stage" }, before: ready, async play(s) { await s.wait(1200); await s.on(); await s.wait(2600); } },
  "theme.accentOn": { ...GAME, see: { x: 400, y: 0, width: 960, height: 600 }, wide: 960, settings: { "theme.accent": "#e23c7c" }, before: ready, async play(s) { await s.wait(1200); await s.on(); await s.wait(1900); } },
  "theme.accent": { ...GAME, see: { x: 860, y: 40, width: 560, height: 350 }, wide: 560, settings: { "theme.accentOn": true }, off: false, before: ready, play: each("theme.accent", [["#7c5cff", "Purple"], ["#e23c7c", "Pink"], ["#f2a02b", "Orange"], ["#1fa971", "Green"]], 1000) },
  "theme.background": { ...BEHIND, settings: NARROW, offPatch: { "theme.background": "" }, before: ready, async play(s) { await s.wait(1200); await s.on({ "theme.background": LAND() }); await s.wait(2200); } },
  "theme.backgroundDim": { ...BEHIND, settings: { ...NARROW, "theme.background": LAND() }, off: false, before: ready, play: each("theme.backgroundDim", [[0, "0%"], [30, "30%"], [60, "60%"], [90, "90%"]], 900) },
  "theme.backgroundBlur": { ...BEHIND, settings: { ...NARROW, "theme.background": LAND(), "theme.backgroundDim": 0 }, off: false, before: ready, play: each("theme.backgroundBlur", [[0, "0"], [8, "8"], [20, "20"]], 1100) },
  "theme.font": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, offPatch: { "theme.font": "default" }, before: ready, play: each("theme.font", [["system", "System UI"], ["verdana", "Verdana"], ["mono", "Monospace"]], 1200) },
  "theme.googleFont": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, offPatch: { "theme.font": "google", "theme.googleFont": "" }, async before(s) {
    // Google's sheet and font files: the studio lets nothing through but Roblox
    await s.page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (r) => { const d = await download(r.request().url()); await r.fulfill({ status: d.status, headers: { "content-type": d.type, "access-control-allow-origin": "*" }, body: d.body }); });
    for (const f of ["Fredoka", "Orbitron", "Caveat"]) { await s.set({ "theme.font": "google", "theme.googleFont": f }); await s.wait(1200); }
    await ready(s);
  }, play: each("theme.googleFont", [["Fredoka", "Fredoka"], ["Orbitron", "Orbitron"], ["Caveat", "Caveat"]], 1200) },
  "theme.roundness": { page: "/home", see: { x: 296, y: 0, width: 900, height: 562 }, wide: 900, offPatch: { "theme.roundness": "default" }, before: ready, play: each("theme.roundness", [["square", "Square"], ["sharp", "Sharp"], ["round", "Extra round"]], 1200) },
  "theme.noThumbBackground": FACES,
  "theme.noProfileFrame": FACES,
  "theme.scrollbar": { ...BAR, offPatch: { "theme.scrollbar": "default" }, settings: CUSTOM.settings, play: each("theme.scrollbar", [["theme", "Match the theme"], ["custom", "Custom"], ["hidden", "Hidden"]], 1300) },
  "theme.scrollbarWidth": { ...CUSTOM, play: each("theme.scrollbarWidth", [[6, "6 px"], [16, "16 px"], [32, "32 px"]], 1100) },
  "theme.scrollbarRadius": { ...CUSTOM, ...END, play: each("theme.scrollbarRadius", [[0, "0"], [4, "4"], [12, "12"]], 1100) },
  "theme.scrollbarThumb": { ...CUSTOM, play: each("theme.scrollbarThumb", [["#ff5c8a", "Pink"], ["#3ecf8e", "Green"], ["#ffc93c", "Yellow"]], 1100) },
  "theme.scrollbarTrack": { ...CUSTOM, ...END, play: each("theme.scrollbarTrack", [["#2a2233", "Dark"], ["#24478f", "Blue"], ["#f2f2f5", "White"]], 1100) },
  "theme.logo": { page: "/home", see: { x: 0, y: 0, width: 560, height: 350 }, wide: 560, offPatch: { "theme.logo": "" }, before: ready, async play(s) { await s.wait(1200); await s.on({ "theme.logo": LOGO() }); await s.wait(1900); } },
  "perf.lighter": { ...BEHIND, settings: { ...NARROW, "theme.background": LAND(), "theme.backgroundDim": 0, "theme.backgroundBlur": 14 }, before: ready, async play(s) { await s.wait(1300); await s.on(); await s.wait(2000); } },
  "layout.width": { ...BIG, page: "/users/friends", answers: {}, offPatch: { "layout.width": 100 }, before: ready, play: each("layout.width", [[80, "80%"], [120, "120%"], [140, "140%"]], 1100) },
  "list.cardSize": { crf: 42, page: "/home", see: { x: 296, y: 340, width: 1140, height: 560 }, wide: 1140, offPatch: { "list.cardSize": "" }, before: ready, play: each("list.cardSize", [["compact", "Compact"], ["large", "Large"]], 1500) },
  "list.lockScroll": { page: "/home", see: { x: 296, y: 350, width: 860, height: 340 }, wide: 860, before: ready, async play(s) {
    const swipe = async () => { for (let i = 0; i < 22; i++) { await s.page.mouse.wheel(i < 11 ? 30 : -30, 0); await s.wait(28); } };
    await s.move({ x: 700, y: 520 }, 500); await swipe(); await s.wait(400); await s.on(); await s.wait(500); await swipe(); await s.wait(600);
  } },
  "adv.customCss": { page: "/home", see: { x: 296, y: 350, width: 860, height: 340 }, wide: 860, offPatch: { "adv.customCss": "" }, before: ready, async play(s) {
    await s.wait(1100); for (const css of ["img { border-radius: 50% }", "img { filter: grayscale(1) }"]) { await s.set({ "adv.customCss": css.replace(" }", "!important }") }); await s.label(css, true); await s.wait(1500); }
  } },
  "ui.classicPlaceIcons": { page: "/home", see: { x: 296, y: 350, width: 900, height: 330 }, wide: 900, answers: NO_ICON, before: ready, async play(s) { await s.wait(1200); await s.on(); await s.wait(1900); } },
  "retro.page2016": { ...FULL, async before(s) { await light(s); await ready(s); }, async play(s) { await s.wait(1200); await s.on(); await s.wait(2000); } },
  "retro.header": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, before: ready, async play(s) { await s.wait(1200); await s.on(); await s.wait(1800); } },
  "retro.flat": { page: "/catalog", see: { x: 206, y: 40, width: 620, height: 388 }, wide: 620, css: "body{pointer-events:none}", pointer: false, async before(s) { await light(s); await ready(s); }, async play(s) { await s.wait(1200); await s.on(); await s.wait(1900); } },
  "retro.compact": { page: "/home", see: { x: 0, y: 440, width: 420, height: 262 }, wide: 420, before: ready, async play(s) { for (let i = 0; i < 2; i++) { await s.off(); await s.wait(1100); await s.on(); await s.wait(i ? 900 : 1300); } } },
  "layout.editor": { page: "/home", see: { x: 30, y: 0, width: 1400, height: 875 }, wide: 1400, crf: 43, off: false, before: ready, async play(s) {
    await s.click("#navbar-settings", 500); await s.wait(500); await s.click(s.page.getByText("Layout", { exact: true }).first(), 500); await s.wait(700);
    for (const n of ["Newsroom", "Official Store"]) await s.click(s.page.locator("#rx-lay li.row", { hasText: n }).locator("[role=switch],input").first(), 500);
    await s.wait(900);
  } },
  "theme.creatorMode": { page: "/my/account", crf: 42, off: false, settings: { "theme.creatorMode": "visual" }, async before(s) {
    await s.page.locator("#roxtra-panel #roxtra").click(); await s.wait(1500); await s.page.locator("#nav-look").click(); await s.page.locator(".pp-grid").waitFor(); await s.wait(1200);
    await s.page.getByRole("button", { name: "Create a theme" }).click(); await s.page.locator(".pc-work").waitFor(); await s.wait(1200); const b = await s.page.locator(".pk-pic").first().boundingBox(); await s.page.mouse.move(b.x + 50, b.y + 50); await s.frame({ x: b.x - 40, y: b.y + b.height - 240, width: 800, height: 500 }, { wide: 800, pad: 0 });
  }, async play(s) {
    const pic = s.page.locator(".pk-pic").first();
    await s.label("Visual preview", true); await s.click(pic, 700, 0.5, 0.45); await s.wait(1100);
    await s.set({ "theme.creatorMode": "classic" }); await s.page.getByRole("button", { name: "Close", exact: true }).first().click(); await s.wait(350);
    await s.page.getByRole("button", { name: "Create a theme" }).click(); await s.label("List of fields", true); await s.wait(2000);
  } },
  "ui.siteFixes": { page: "/home", see: { x: 1040, y: 0, width: 400, height: 250 }, wide: 400, css: "body{pointer-events:none}", pointer: false, before: ready, async play(s) { for (let i = 0; i < 2; i++) { await s.off(); await s.wait(1100); await s.on(); await s.wait(i ? 900 : 1300); } } },
  "ui.smoothMotion": { page: "/home", see: { x: 920, y: 0, width: 520, height: 325 }, wide: 520, before: ready, async play(s) {
    const menu = async () => { await s.click("#navbar-settings", 350); await s.wait(700); await s.press(); await s.wait(350); };
    await menu(); await s.on(); await s.wait(400); await menu(); await menu();
  } },
  "perf.reduceMotion": { page: "/home", see: { x: 540, y: 350, width: 900, height: 330 }, wide: 900, before: ready, async play(s) {
    const go = async (way) => { await s.click(s.page.locator(`[data-rx-hs="sort:continue"] [data-testid=game-carousel-scroll-bar].${way}`).first(), 350); await s.wait(700); };
    await s.move({ x: 1300, y: 500 }, 300); await go("next"); await s.wait(300); await s.on(); await s.wait(300); await go("prev"); await s.wait(300);
  } },
  "ui.dateFormat": { page: "/home", off: false, wide: 900, store: PLAYED(), async before(s) {
    await own(s, "playtime.html"); await s.wait(2000); await sessions(s); await s.frame(s.page.locator(".pt-rec").nth(2));
  }, async play(s) { await s.wait(900); for (const [v, name] of [["yyyy-mm-dd", "Year-Month-Day"], ["dd.mm.yyyy", "Day.Month.Year"], ["mmmm d, yyyy", "Full month first"]]) { await s.set({ "ui.dateFormat": v }); await s.page.reload(); await sessions(s); await s.label(name, true); await s.wait(1000); } } },
};
export default Object.fromEntries(Object.entries(scenes).map(([id, x]) => [id, { ...x, settings: { ...PLAIN, ...x.settings } }]));
