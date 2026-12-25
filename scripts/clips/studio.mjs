// Films the built extension on Roblox's real pages, signed in as a made-up player (people.mjs). The browser itself reaches nothing: every
// request is answered here. Kept pages (clean.mjs) and downloads live outside the repo, in RX_CLIPS.
// A scene (scenes/<name>.mjs exports { "setting.id": scene }):
//   page      the address, "/home"                       settings  stored before the page opens, { "a.b": true }
//   answers   { "https://host/path*": JSON or ({ url, method, body }) => JSON }, asked before answers.mjs
//   store     other things in chrome.storage.local       css       extra styles for the page
//   see       what the clip shows: a selector, or { x, y, width, height } in page pixels; widened to 16:10
//   wide      how many page pixels wide (default: `see` and 28 around it). Small is good: 640 to 900 reads well
//   at        where `see` sits in the picture: [0.5, 0.5] is the middle, [0, 0.5] left and in the middle
//   spot      the part everybody should look at: a selector; the rest gets darker
//   off       false: the setting is not switched during the clip (it has "Off" and "On" in it otherwise)
//   before    async (s) => {}: open menus, scroll, wait for pictures. Not filmed
//   play      async (s) => {}: filmed. 3 to 7 seconds
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { launchTempContext } from "../../test/temp-profile.mjs";
import { answer, pageOf } from "./answers.mjs";
import { EVERYBODY, HOME, ME } from "./people.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist-test", "chrome"), run = promisify(execFile);
const at = (...p) => path.join(HOME, ...p), sha = (s) => createHash("sha1").update(s).digest("hex");
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "*,content-type,x-csrf-token,authorization", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE", "access-control-expose-headers": "x-csrf-token" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── downloads: what anybody can see without an account, each address once ──
fs.mkdirSync(at("net"), { recursive: true });
let busy = 0;
const queue = [], turn = async () => { if (busy >= 6) await new Promise((r) => queue.push(r)); busy++; }, done = () => { busy--; queue.shift()?.(); };
let csrf = "";
/** { status, type, body } of a public address, from the folder or the network. Without cookies. */
export async function download(url, body) {
  const file = at("net", sha(url + (body ?? "")));
  if (fs.existsSync(file)) { const [status, type] = fs.readFileSync(`${file}.txt`, "utf8").split("\n"); return { status: Number(status), type, body: fs.readFileSync(file) }; }
  await turn();
  try {
    for (let n = 0; ; n++) {
      const r = await fetch(url, { method: body === undefined ? "GET" : "POST", body, headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36", ...(body === undefined ? {} : { "content-type": "application/json", "x-csrf-token": csrf }) }, signal: AbortSignal.timeout(20_000) });
      if (r.status === 403 && r.headers.get("x-csrf-token") && n < 2) { csrf = r.headers.get("x-csrf-token"); continue; }
      if (r.status === 429 && n < 4) { await wait(4000 * (n + 1)); continue; }
      const out = { status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()) };
      if (r.ok) { fs.writeFileSync(`${file}.txt`, `${out.status}\n${out.type}`); fs.writeFileSync(`${file}.${process.pid}`, out.body); fs.renameSync(`${file}.${process.pid}`, file); }
      return out;
    }
  } finally { done(); }
}

// ── seats: at most this many browsers film on one computer at the same time, or every clip stutters ──
const SEATS = Number(process.env.RX_SEATS ?? 3);
async function seat() {
  for (;;) {
    for (let i = 0; i < SEATS; i++) {
      const f = at(`seat-${i}`);
      try { fs.writeFileSync(f, String(process.pid), { flag: "wx" }); const leave = () => fs.rmSync(f, { force: true }); process.once("exit", leave); return leave; } catch {
        try { process.kill(Number(fs.readFileSync(f, "utf8")), 0); } catch (e) { if (e.code === "ESRCH") fs.rmSync(f, { force: true }); }
      }
    }
    await wait(700);
  }
}

// ── the pointer and the small "Off" / "On" label, on top of everything, never in the way ──
const overlay = () => {
  if (window !== top) return;
  if (location.hostname === "www.roblox.com") localStorage.setItem("theme", JSON.stringify({ version: 0, data: [[90000000001, 1]] }));
  const make = () => {
    if (window.__clip || !document.body) return;
    const box = document.createElement("div");
    box.popover = "manual";
    box.style.cssText = "all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;background:none;overflow:visible;pointer-events:none;display:block";
    box.innerHTML = `<i id=s style="position:absolute;border-radius:14px;box-shadow:0 0 0 4000px rgb(8 9 12/.62);opacity:0;transition:opacity .25s"></i><svg id=c width=26 height=26 viewBox="0 0 24 24" style="position:absolute;left:0;top:0;translate:-60px -60px;filter:drop-shadow(0 1px 2px #0009)"><path d="M5 2.5v17l4.6-4.2 2.9 6.5 3-1.3-2.9-6.4 6.2-.5z" fill="#fff" stroke="#16181c" stroke-width="1.4" stroke-linejoin="round"/></svg><b id=l style="position:absolute;font:700 14px/18px 'Builder Sans',Arial,sans-serif;padding:5px 13px;border-radius:99px;box-shadow:0 1px 8px #0008;opacity:0;transition:opacity .16s,background .16s,color .16s"></b>`;
    document.documentElement.append(box);
    const c = box.querySelector("#c"), l = box.querySelector("#l"), spot = box.querySelector("#s");
    const raise = () => { try { box.hidePopover(); } catch {} try { box.showPopover(); } catch {} };
    raise();
    // a window that opens later would cover the pointer
    new MutationObserver((m) => { if (m.some((x) => x.target !== box && !box.contains(x.target))) raise(); }).observe(document, { subtree: true, attributes: true, attributeFilter: ["open"] });
    window.__clip = {
      raise, at: (x, y) => { c.style.translate = `${x - 5}px ${y - 2}px`; }, down: (on) => { c.style.scale = on ? ".86" : "1"; },
      spot: (r) => { if (r) Object.assign(spot.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` }); spot.style.opacity = r ? "1" : "0"; },
      label: (text, on, x, y) => { l.textContent = text || l.textContent; l.style.opacity = text ? "1" : "0"; l.style.background = on ? "#fff" : "#2b2d31"; l.style.color = on ? "#121215" : "#d5d7dd"; l.style.left = `${x}px`; l.style.top = `${y}px`; },
    };
  };
  make(); document.addEventListener("DOMContentLoaded", make);
};

/** "2160x1350" of a JPEG. */
const sizeOf = (b) => { for (let i = 2; b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`; };
/** One browser for many clips. `answers`: { "url glob": JSON or (q) => JSON } before all others. */
export async function openStudio({ width = 1440, height = 900, scale = 1.5, bars = false } = {}) {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // what we start gets it too. Behind the programs in use, but not "idle": that starves on a busy computer, and pages stop loading
  const leave = await seat(), ctx = await launchTempContext("rx-clips-", { channel: "chromium", headless: true, ...(bars && { ignoreDefaultArgs: ["--hide-scrollbars"] }), viewport: null, colorScheme: "dark", locale: "en-US", timezoneId: "America/New_York",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--host-resolver-rules=MAP * ~NOTFOUND", `--window-size=${width + 16},${height + 95}`, `--force-device-scale-factor=${scale}`, ...(bars ? [] : ["--hide-scrollbars"]), "--font-render-hinting=none", "--force-color-profile=srgb"] });
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 25_000 }), missing = new Map();
  await worker.evaluate(async () => { for (let i = 0; i < 100 && !(await chrome.storage.local.get("roxtra.settingsMigrated"))["roxtra.settingsMigrated"]; i++) await new Promise((r) => setTimeout(r, 50)); });
  const store = (patch) => worker.evaluate((p) => chrome.storage.local.set(p), patch);
  const set = (patch) => worker.evaluate(async (p) => { const k = "roxtra.settings", g = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...g[k], ...p } }); }, patch);
  let own = [];
  await ctx.addInitScript(overlay);
  await ctx.route(/^https?:/, async (route) => {
    const q = route.request(), url = q.url(), method = q.method(), body = q.postData() ?? undefined;
    const json = (o, status = 200) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(o) }).catch(() => {});
    const file = (r) => route.fulfill({ status: r.status, headers: { ...cors, "access-control-allow-origin": "*", "content-type": r.type }, body: r.body }).catch(() => {});
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors }).catch(() => {});
    try {
      const mine = own.find(([re]) => re.test(url));
      if (mine) { const a = typeof mine[1] === "function" ? await mine[1]({ url, method, body }) : mine[1]; if (a !== undefined) return json(a); }
      if (q.resourceType() === "document") { const name = pageOf(new URL(url)); if (!name) { missing.set(`page ${url}`, 1); return route.abort().catch(() => {}); } return route.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(at("pages", `${name}.html`), "utf8") }).catch(() => {}); }
      const face = /^https:\/\/tr\.rbxcdn\.com\/clips\/(\d+)-(head|body)\.png/.exec(url);
      if (face) return file({ status: 200, type: "image/png", body: fs.readFileSync(at("people", `${face[1]}-${face[2]}.png`)) });
      const a = await answer({ url, method, body, download });
      if (a !== undefined) return json(a);
      if (/^https:\/\/[\w.-]+\.(rbxcdn|roblox)\.com\/.*\.(js|css|png|svg|webp|jpe?g|gif|woff2?|json)(\?|$)/.test(url) || /^https:\/\/([\w-]+\.)?rbxcdn\.com\//.test(url)) return file(await download(url));
    } catch (e) { missing.set(`${method} ${url} ${e}`, 1); return route.abort().catch(() => {}); }
    missing.set(`${method} ${url}${body ? ` ${body.slice(0, 160)}` : ""}`, 1);
    return route.abort().catch(() => {});
  });
  const toRegex = (glob) => new RegExp("^" + glob.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*") + "$");

  /** Opens the page of a scene, signed in as Milo. */
  async function open(scene) {
    own = Object.entries(scene.answers ?? {}).map(([g, a]) => [toRegex(g), a]);
    if (scene.store) await store(scene.store);
    if (scene.settings) await set(scene.settings);
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(new URL(scene.page, "https://www.roblox.com").href, { waitUntil: "load", timeout: 25_000 });
    if (scene.css) await page.addStyleTag({ content: scene.css });
    return page;
  }

  /** Films one scene into `out` (webm). Gives { file, seconds, size, box }. */
  async function film(id, scene, out) {
    const page = await open(scene), cdp = await ctx.newCDPSession(page), dir = fs.mkdtempSync(at("film-")), frames = [];
    let pos = { x: width / 2, y: height * 0.75 }, box = null;
    const loc = (t) => typeof t === "string" ? page.locator(t).first() : t;
    const show = (text, on) => page.evaluate(([t, o, x, y]) => window.__clip?.label(t, o, x, y), [text, on, box.x + 14, box.y + box.height - 42]);
    const s = {
      page, ctx, worker, id, set, store, wait,
      /** The part of the page the clip shows: an element or { x, y, width, height }, as 16:10. */
      async frame(target, { pad = 28, wide = scene.wide, at: [ax, ay] = scene.at ?? [0.5, 0.5] } = {}) {
        const el = typeof target === "string" || target?.boundingBox ? loc(target) : null;
        if (el) await el.scrollIntoViewIfNeeded();
        const b = el ? await el.boundingBox() : target;
        if (!b) throw new Error(`${id}: nothing to film at ${target}`);
        const w = Math.min(wide ?? Math.max(b.width + 2 * pad, (b.height + 2 * pad) * 1.6), width, height * 1.6), h = w / 1.6;
        const put = (from, size, all, part, k) => Math.max(0, Math.min(all - size, from - pad + (part + 2 * pad - size) * k));
        return box = { x: put(b.x, w, width, b.width, ax), y: put(b.y, h, height, b.height, ay), width: w, height: h };
      },
      /** Everything but this gets darker. Nothing: light again. */
      async spot(target, pad = 10) { const b = target && await loc(target).boundingBox(); await page.evaluate((r) => window.__clip?.spot(r), b ? { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } : null); },
      async move(target, ms = 550, dx = 0.5, dy = 0.5) {
        const b = target.x === undefined || target.boundingBox ? await loc(target).boundingBox() : null, to = b ? { x: b.x + b.width * dx, y: b.y + b.height * dy } : target, from = pos, t0 = performance.now();
        for (let k = 0; k < 1;) { k = Math.min(1, (performance.now() - t0) / ms); const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; pos = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }; await Promise.all([page.mouse.move(pos.x, pos.y), page.evaluate(([x, y]) => window.__clip?.at(x, y), [pos.x, pos.y])]); }
      },
      async press(button = "left") { await page.evaluate(() => window.__clip?.down(true)); await page.mouse.down({ button }); await wait(90); await page.mouse.up({ button }); await page.evaluate(() => window.__clip?.down(false)); },
      async click(target, ms) { await s.move(target, ms); await wait(120); await s.press(); },
      async type(text, each = 70) { for (const c of text) { await page.keyboard.type(c); await wait(each); } },
      async scroll(dy, ms = 700) { const t0 = performance.now(); let gone = 0; for (let k = 0; k < 1;) { k = Math.min(1, (performance.now() - t0) / ms); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, to = Math.round(dy * e); if (to !== gone) await page.mouse.wheel(0, to - gone); gone = to; await wait(12); } },
      /** The setting off, or on, with the label that says so. */
      async off(patch = { [id]: false }) { await set(patch); await show("Off", false); },
      async on(patch = { [id]: true }) { await set(patch); await show("On", true); },
      label: show,
    };
    try {
      if (scene.before) await scene.before(s);
      if (!box) await s.frame(scene.see ?? "body");
      if (scene.spot) await s.spot(scene.spot);
      if (scene.play.length && scene.off !== false) await s.off(scene.offPatch ?? { [id]: false });
      await wait(scene.settle ?? 700);
      await page.mouse.move(pos.x, pos.y);
      if (scene.pointer !== false) { pos = { x: box.x + box.width * 0.82, y: box.y + box.height * 0.86 }; await page.mouse.move(pos.x, pos.y); await page.evaluate(([x, y]) => { window.__clip.raise(); window.__clip.at(x, y); }, [pos.x, pos.y]); }
      cdp.on("Page.screencastFrame", (f) => { frames.push({ t: f.metadata.timestamp, data: Buffer.from(f.data, "base64") }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
      // a frame comes only when something moves, and on a busy computer the last one can be missed: the clip would say "On" and show "Off"
      await page.evaluate(() => { const dot = document.createElement("i"); let n = 0; dot.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;z-index:2147483647;pointer-events:none"; document.documentElement.append(dot); setInterval(() => { dot.style.background = ++n % 2 ? "#0001" : "#0002"; }, 120); });
      const start = Date.now() / 1000;
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: Math.ceil(width * scale), maxHeight: Math.ceil(height * scale), everyNthFrame: 1 });
      await scene.play(s);
      await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => setTimeout(() => { window.__clip?.raise(); go(); }, 400)))).catch(() => {}); // a busy computer is behind: the last change ends before the clip does
      await wait(scene.hold ?? 900);
      const end = Date.now() / 1000;
      await cdp.send("Page.stopScreencast").catch(() => {});
      if (!frames.length) throw new Error(`${id}: no frames`);
      // now and then one comes at half the size: the clip would jump
      const sizes = frames.map((f) => sizeOf(f.data)), usual = sizes[sizes.length >> 1]; for (let i = frames.length; i--;) if (sizes[i] !== usual) frames.splice(i, 1);
      // the picture stands still between two frames: each stays until the next one
      const list = frames.map((f, i) => { const file = path.join(dir, `${String(i).padStart(5, "0")}.jpg`); fs.writeFileSync(file, f.data); const from = i ? f.t : Math.min(f.t, start), to = frames[i + 1]?.t ?? end; return `file '${file.replaceAll("\\", "/")}'\nduration ${Math.max(0.001, to - from).toFixed(4)}`; });
      fs.writeFileSync(path.join(dir, "list.txt"), `${list.join("\n")}\nfile '${path.join(dir, `${String(frames.length - 1).padStart(5, "0")}.jpg`).replaceAll("\\", "/")}'\n`);
      const k = scale, even = (n) => Math.round(n / 2) * 2, crop = `crop=${even(box.width * k)}:${even(box.height * k)}:${Math.round(box.x * k)}:${Math.round(box.y * k)}`, W = scene.width ?? Math.min(1120, even(box.width * k));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", `fps=${scene.fps ?? 30},${crop},scale=${W}:${even(W / 1.6)}:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p`,
        "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", // the pictures are full range, and graphics cards stop at a VP9 film like that
        "-an", "-c:v", "libvpx-vp9", "-crf", String(scene.crf ?? 39), "-b:v", "0", "-row-mt", "1", "-cpu-used", "1", "-g", "240", out]);
      return { file: out, seconds: +(end - start).toFixed(1), frames: frames.length, kb: Math.round(fs.statSync(out).size / 1024), box };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      await page.close().catch(() => {});
    }
  }
  return { ctx, worker, set, store, open, film, missing, people: EVERYBODY, me: ME, close: () => ctx.close().finally(leave) };
}
