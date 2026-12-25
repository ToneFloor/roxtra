// Clips for Avatar. What a scene can do: ../studio.mjs.
// Roblox gives 3D models of avatars only to who is signed in. So ROXTRA's own engine builds the figure from the items' public files, and this file
// writes it down the way Roblox's servers do (OBJ, MTL, PNG), beside the studio's downloads.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { answer, wearing } from "../answers.mjs";
import { HOME, ME } from "../people.mjs";
import { download } from "../studio.mjs";

const T = { timeout: 40_000 }, sha = (s) => createHash("sha1").update(s).digest("hex"), net = (url) => path.join(HOME, "net", sha(url));
/** Puts a file where download() looks first. */
const keep = (url, type, body) => { fs.writeFileSync(net(url), body); fs.writeFileSync(`${net(url)}.txt`, `200\n${type}`); return url; };
const ask = async (url, body) => JSON.parse((await download(url, body && JSON.stringify(body))).body);

// ── items: all by Roblox itself ──
const CAP = 48474313, HORNS = 215718515, ICE_HORNS = 74891470, EARS = 1374269, CROWN = 139152472, SHARK = 11378720725, VALK = 1365767, FEDORA = 1285307, HOOD = 617605556, AVIATORS = 376526673, SHADES = 376527500, PATCH = 74970669, SCARF = 99860652, PHONES = 1241219992, PARROT = 20721256, CROW = 106709021, MONKEY = 186958188;
const ICE_WINGS = 188702967, RED_WINGS = 409739014, ANGEL_WINGS = 192557913, BAT_WINGS = 302281482, GUITAR = 417455866, SWORDS = 106690045, TAIL = 335079036, HAIR = 301819935, GLASSES = 301820724, HELLO = 3576686446, SALUTE = 3360689775, TILT = 3360692915, APPLAUD = 5915779043, SHRUG = 3576968026, GODLIKE = 3823158750, LINE = 4049646104, FLOSS = 5917570207;
/** What Milo owns, the newest first. */
const OWNED = [ICE_WINGS, CAP, HORNS, PARROT, 398633584, RED_WINGS, CROWN, AVIATORS, VALK, 398633812, SCARF, GUITAR, SHARK, 607785314, ICE_HORNS, TAIL, 376548738, FEDORA, EARS, 398635081, ANGEL_WINGS, PATCH, CROW, 382537569, HOOD, SWORDS, SHADES, 376524487, 144076436, BAT_WINGS, PHONES, 417457461, MONKEY, 398635338, 26658141, 607702162, 4047884939, 11884330, 80922374, 1029025, 382538059, 323476364, 28503039, 144076760, 63690008, 215719598, 62724852,
  HELLO, SALUTE, TILT, APPLAUD, SHRUG, GODLIKE, LINE, FLOSS];
const known = new Map();
/** Items as an avatar has them: { id, name, assetType }. */
async function items(ids) {
  const news = ids.filter((id) => !known.has(id));
  if (news.length) for (const x of (await ask("https://catalog.roblox.com/v1/catalog/items/details", { items: news.map((id) => ({ itemType: "Asset", id })) })).data) known.set(x.id, { id: x.id, name: x.name.trim(), assetType: { id: x.assetType, name: KIND[x.assetType] ?? "Item" }, currentVersionId: x.id * 10 });
  return ids.map((id) => known.get(id)).filter(Boolean);
}
const KIND = { 2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm", 30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory", 45: "FrontAccessory", 46: "BackAccessory", 47: "WaistAccessory", 61: "EmoteAnimation", 78: "MoodAnimation", 79: "DynamicHead" };
const FACE = { id: 31117267, name: "Skeptic", assetType: { id: 18, name: "Face" }, currentVersionId: 1 }; known.set(FACE.id, FACE);
/** One of Roblox's official characters. The head files of the newer ones are only for who is signed in, so those get Roblox's old head and Milo's face. */
const character = async (look) => { const w = await wearing({ look }, download); for (const a of w.assets) known.set(a.id, a); return CLOSED.includes(look) ? { ...w, assets: [...w.assets.filter((a) => ![78, 79].includes(a.assetType.id)), FACE] } : w; };
const CLOSED = [125, 358, 372];
/** Milo's saved outfits: [Roblox's official character, the name he gave it]. Their pictures are public. */
const SAVED = [[125, "Everyday"], [107, "Robot day"], [142, "Green archer"], [148, "Rock show"], [41, "Detective"], [358, "Skate park"], [352, "Space crew"], [372, "Fairy lights"], [327, "Swamp party"]];
const saved = async (list) => Promise.all(list.map(async ([look, name]) => { const w = await character(look); return { id: w.outfit, name, w }; }));

// ── figures ──
let hand; const browser = new Promise((ok) => { hand = ok; }); // Roblox's page asks for its first picture before the scene is given its browser
/** An item's file. The address Roblox gives for it runs out after a day or two. */
async function fileOf(id) {
  const where = async (more) => (await ask(`https://assetdelivery.roblox.com/v2/asset?id=${id}${more}`)).locations?.[0]?.location;
  let to = await where(""), r = to && await download(to);
  if (to && r.status !== 200) { to = await where(`&t=${Math.floor(Date.now() / 3_600_000)}`); r = to && await download(to); }
  return r?.status === 200 ? { to, body: r.body } : null;
}
const inPage = async ({ look, flat }) => {
  const missed = [], jobs = new Map(), asks = new Map(), w = new Worker("/avatar/page/engine-build.js", { type: "module" }); let n = 0;
  const file = async (ref) => { try { return typeof ref === "string" ? await (await fetch(`/avatar/assets/rbxasset/${ref}`)).arrayBuffer() : Uint8Array.from(atob(await window.rxFile(ref)), (c) => c.charCodeAt(0)).buffer; } catch { missed.push(ref); return null; } };
  w.onmessage = async ({ data: m }) => {
    if (m.is === "need") { const b = await file(m.ref); w.postMessage({ do: "file", n: m.n, bytes: b, gone: !b }, b ? [b] : []); }
    else if (m.is === "figure" || m.is === "failed") jobs.get(m.seq)(m.figure ?? null); else if (m.is === "clip") asks.get(m.n)(m);
  };
  const link = { retry() {}, load: async (ref) => { const bytes = await file(ref); return { bytes, gone: !bytes }; }, clip: (ref) => new Promise((ok) => { asks.set(++n, ok); w.postMessage({ do: "clip", n, ref }); }),
    make: (l, bg, exact, have, who, aside, move) => new Promise((ok) => { jobs.set(++n, (f) => ok({ f, late: false, bare: false })); w.postMessage({ do: "make", seq: n, aside, look: l, bg, exact, have, who, move }); }) };
  if (flat) { // Roblox's picture: its own camera, and nothing behind the figure
    const been = new Set(), find = async (f) => { if (been.has(f)) return null; been.add(f); const t = await (await fetch(`/avatar/page/${f}`)).text(), hit = /engine-(?!build)[\w-]+\.js/.exec(t); if (hit) return hit[0]; for (const [x] of t.matchAll(/[\w-]+-\w{8}\.js/g)) { const r = await find(x); if (r) return r; } return null; };
    const name = await find("main.js"), { startEngine, SUN, MOON } = await import(`/avatar/page/${name}`), box = document.createElement("div"), end = new AbortController();
    box.style.cssText = "width:420px;height:420px"; document.body.append(box);
    let went; const done = new Promise((ok) => { went = ok; }), e = await startEngine(box, { effects: true, exact: false, muted: true, dark: true, me: 0 }, (s) => { if (s.state !== "loading") went(s); }, end.signal, { link, d: null, made: null });
    e.show({ look, bg: null }); const said = await done;
    e.pose({ kind: "body", old: true, fov: 70, turn: 0, distance: 1 }); e.studio({ fov: e.lens, sun: { color: "#ffffff", power: SUN }, moon: { color: "#ffffff", power: MOON }, ambient: true, shadow: false, clear: true, back: "#000000" });
    await new Promise((r) => setTimeout(r, 900));
    const b = new Uint8Array(await (await e.shot(420, "png")).arrayBuffer()); end.abort(); w.terminate(); box.remove();
    let t = ""; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return { png: btoa(t), said, missed };
  }
  const { f } = await link.make(look, null, false, [], 0, false, null); w.terminate();
  if (!f) throw new Error("no figure");
  const point = (c, x, y, z) => [c[0] + c[3] * x + c[4] * y + c[5] * z, c[1] + c[6] * x + c[7] * y + c[8] * z, c[2] + c[9] * x + c[10] * y + c[11] * z];
  const mul = (a, b) => { const r = point(a, b[0], b[1], b[2]); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[3 + i * 3] * b[3 + j] + a[4 + i * 3] * b[6 + j] + a[5 + i * 3] * b[9 + j]); return r; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const geos = new Map(f.geos.map((g) => [g.key, g])), images = new Map(f.images.map((i) => [i.key, i])), handles = look.assets.filter((a) => [8, 41, 42, 43, 44, 45, 46, 47].includes(a.assetType.id)).map((a) => a.id);
  const out = ["mtllib m"], mtl = [], pngs = [], min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], same = f.tones.every((t) => t.join() === f.tones[0].join()); let v0 = 0, k = 0;
  for (const p of f.pieces) {
    const g = geos.get(p.geo); if (!g) continue;
    const M = p.bone < 0 ? p.place : mul(f.bones[p.bone].at, p.place), N = [cross([M[6], M[7], M[8]], [M[9], M[10], M[11]]), cross([M[9], M[10], M[11]], [M[3], M[4], M[5]]), cross([M[3], M[4], M[5]], [M[6], M[7], M[8]])]; // the rows that turn normals, also of a stretched part
    const flip = M[3] * N[0][0] + M[4] * N[0][1] + M[5] * N[0][2] < 0 ? -1 : 1, count = g.pos.length / 3, dyed = g.col && g.col.some((c, i) => i % 4 < 3 && c < 250);
    for (let i = 0; i < count; i++) {
      const v = point(M, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]), q = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], nn = unit(N.map((r) => (r[0] * q[0] + r[1] * q[1] + r[2] * q[2]) * flip));
      v.forEach((x, j) => { min[j] = Math.min(min[j], x); max[j] = Math.max(max[j], x); });
      out.push(`v ${v.map((x) => x.toFixed(4)).join(" ")}${dyed ? ` ${[0, 1, 2].map((c) => (g.col[i * 4 + c] / 255).toFixed(3)).join(" ")}` : ""}`, `vn ${nn.map((x) => x.toFixed(3)).join(" ")}`, `vt ${g.uv[i * 2].toFixed(5)} ${(1 - g.uv[i * 2 + 1]).toFixed(5)}`);
    }
    const s = p.skin, areas = s.tone === "body" && !same && g.area ? [...new Set(g.area)] : [0], h = handles.indexOf(p.id);
    for (const area of areas) {
      const name = `m${++k}`, tone = s.tone === "body" ? f.tones[area] : s.tone, img = s.map === null ? null : images.get(s.map); let png = null;
      if (img) {
        const q = Math.min(1, 512 / Math.max(img.w, img.h)), W = Math.max(1, Math.round(img.w * q)), H = Math.max(1, Math.round(img.h * q)), x = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
        let src = img.bitmap; if (!src) { const t = new OffscreenCanvas(img.w, img.h), d = new ImageData(new Uint8ClampedArray(img.data), img.w, img.h); for (let i = 0; i < d.data.length; i += 4) { const a = d.data[i + 3]; if (a) for (let j = 0; j < 3; j++) d.data[i + j] = Math.min(255, d.data[i + j] * 255 / a); } t.getContext("2d").putImageData(d, 0, 0); src = t; }
        x.drawImage(src, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H), D = d.data; // the skin's colour goes into the picture: OBJ files know no other way
        for (let i = 0; i < D.length; i += 4) { const a = D[i + 3] / 255; for (let j = 0; j < 3; j++) { const t = D[i + j] / 255; D[i + j] = 255 * Math.min(1, s.mode === "over" ? t * a * s.by[j] + tone[j] * (1 - a) : s.mode === "tint" ? t * (1 - a + tone[j] * a) : t * s.by[j]); } if (s.mode !== "holes") D[i + 3] = 255; }
        x.putImageData(d, 0, 0); const b = new Uint8Array(await (await x.canvas.convertToBlob({ type: "image/png" })).arrayBuffer()); let t = ""; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); png = btoa(t);
      }
      if (png) pngs.push([name, png]);
      mtl.push(`newmtl ${name}`, `Kd ${(img ? [1, 1, 1] : tone.map((t, j) => t * (s.mode === "over" ? 1 : s.by[j]))).map((v) => v.toFixed(4)).join(" ")}`, `d ${s.alpha}`, ...(png ? [`map_Kd @${name}@`] : []));
      out.push(`g ${h >= 0 ? `Handle${h + 1}` : `Player${p.id || 1}`}`, `usemtl ${name}`);
      for (let i = 0; i < g.idx.length; i += 3) { if (areas.length > 1 && g.area[g.idx[i]] !== area) continue; out.push(`f ${[0, 1, 2].map((j) => { const v = g.idx[i + j] + v0 + 1; return `${v}/${v}/${v}`; }).join(" ")}`); }
    }
    v0 += count;
  }
  return { obj: out.join("\n"), mtl: mtl.join("\n"), pngs, min, max, missed };
};
let lab = null, turn = Promise.resolve();
/** Runs in a page of the extension, one after the other. */
const build = (what) => turn = turn.catch(() => {}).then(async () => {
  const ctx = await browser;
  if (!lab || lab.isClosed()) {
    lab = await ctx.newPage(); await lab.setViewportSize({ width: 500, height: 500 }); await lab.goto(`chrome-extension://${new URL(ctx.serviceWorkers()[0].url()).host}/licences.txt`);
    await lab.exposeFunction("rxFile", async (id) => { const f = await fileOf(id); if (!f) throw new Error(`no file ${id}`); return f.body.toString("base64"); });
  }
  return lab.evaluate(inPage, what);
});
const PARTS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"], R1 = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, skin = (c) => Object.fromEntries(PARTS.map((p) => [`${p}Color3`, c]));
/** What someone wears, in any of Roblox's ways to write it, as the engine takes it. */
async function lookOf(a) {
  const typed = new Map((await items(a.assets.map((x) => x.id))).map((x) => [x.id, x])), hash = (c) => `#${String(c).replace("#", "")}`;
  return { type: a.playerAvatarType?.playerAvatarType ?? a.playerAvatarType ?? "R15", assets: a.assets.filter((x) => typed.has(x.id)).map((x) => ({ ...typed.get(x.id), ...(x.meta ? { meta: x.meta } : {}) })), scales: { ...R1, ...(a.scales ?? a.scale) },
    colors: Object.fromEntries(PARTS.map((p) => [`${p}Color3`, hash(a.bodyColor3s?.[`${p}Color3`] ?? a.bodyColors?.[`${p}Color`] ?? "EAB892")])) };
}
/** The same for the same look, however it was asked for. */
const keyOf = (l) => sha(JSON.stringify([l.type, l.assets.map((a) => [a.id, a.meta && Object.keys(a.meta).length ? a.meta : 0]).sort((a, b) => a[0] - b[0]), Object.keys(R1).map((k) => +Number(l.scales[k]).toFixed(3)), PARTS.map((q) => l.colors[`${q}Color3`].toUpperCase())])).slice(0, 16);
/** The address of a look's 3D model, as in Roblox's answers. */
async function model(a) {
  const look = await lookOf(a), base = `https://t0.rbxcdn.com/clips-av-${keyOf(look)}`, url = `${base}-model`;
  if (fs.existsSync(net(url))) return url;
  const r = await build({ look }), xyz = ([x, y, z]) => ({ x, y, z }), mid = r.min.map((v, i) => (v + r.max[i]) / 2), far = Math.hypot(...r.min.map((v, i) => r.max[i] - v)), eye = [-0.4056, 0.25, -0.88];
  if (r.missed.length) console.log(`  model ${keyOf(look)}: no file for ${r.missed.join()}`);
  const pics = Object.fromEntries(r.pngs.map(([name, b]) => [name, keep(`${base}-${name}`, "image/png", Buffer.from(b, "base64"))]));
  return keep(url, "application/json", JSON.stringify({ camera: { position: xyz(mid.map((v, i) => v + eye[i] * far)), direction: xyz(eye), fov: 70 }, aabb: { min: xyz(r.min), max: xyz(r.max) }, obj: keep(`${base}-obj`, "text/plain", r.obj), mtl: keep(`${base}-mtl`, "text/plain", r.mtl.replace(/@(\w+)@/g, (_, n) => pics[n])), textures: Object.values(pics) }));
}
/** The address of its picture. */
async function picture(a) {
  const look = await lookOf(a), url = `https://t0.rbxcdn.com/clips-av-${keyOf(look)}-body.png`;
  if (fs.existsSync(net(url))) return url;
  const r = await build({ look, flat: true });
  if (r.missed.length || r.said.state !== "ready") console.log(`  picture ${keyOf(look)}: ${r.said.state} ${r.said.text ?? ""} no file for ${r.missed.join()}`);
  return keep(url, "image/png", Buffer.from(r.png, "base64"));
}

// ── Roblox's side, with a memory: what a page saves is what it reads next ──
/** `on`, `off`: what Milo wears more and less than his character. `have`: what he owns. `broken`: outfits with an item that is gone, { name: item }. */
function world({ on = [], off = [], over = {}, have = OWNED, outfits = SAVED, emotes = [HELLO, APPLAUD], lately = OWNED, broken = {}, thumbs = [] } = {}) {
  let w = null; const done = (targetId, imageUrl) => ({ targetId, state: "Completed", imageUrl, version: "TN3" });
  const now = () => w ??= (async () => {
    const list = await saved(outfits), base = await character(ME.look), slots = await items(emotes);
    return { list, emotes: slots.map((e, i) => ({ assetId: e.id, assetName: e.name, position: i + 1 })), thumbs,
      worn: { playerAvatarType: "R15", scales: { ...R1 }, bodyColor3s: skin("EAB892"), assets: [...base.assets.filter((a) => !off.includes(a.id)), ...await items(on)], ...over } };
  })();
  const named = async (list) => { const found = new Map((await items(list.map((a) => a.id))).map((a) => [a.id, a])); return list.map((a) => ({ ...(found.get(a.id) ?? { id: a.id, name: `Item ${a.id}`, assetType: a.assetType ?? { id: 8, name: "Hat" } }), ...(a.meta ? { meta: a.meta } : {}) })); };
  const v4 = ({ worn: a, emotes: e, thumbs: t }) => ({ avatarModel: { scales: a.scales, playerAvatarType: a.playerAvatarType, bodyColors: Object.fromEntries(PARTS.map((p) => [`${p}Color`, `#${a.bodyColor3s[`${p}Color3`].replace("#", "")}`])), assets: a.assets }, avatarConfigurations: { emotes: e, background: { backgroundAsset: null }, thumbnailCustomizations: t, profileFrame: null } });
  async function save(b) {
    const x = await now(), m = b.avatarDefinition?.updateAvatarModel ?? {}, c = b.avatarDefinition?.updateAvatarConfig ?? {}, t = b.updateTypes ?? [];
    if (m.assets && (!t.length || t.includes("UpdateAssets"))) x.worn = { ...x.worn, assets: await named(m.assets) };
    if (m.scale ?? m.scales) x.worn = { ...x.worn, scales: { ...x.worn.scales, ...(m.scale ?? m.scales) } };
    if (m.playerAvatarType) x.worn = { ...x.worn, playerAvatarType: m.playerAvatarType.playerAvatarType ?? m.playerAvatarType };
    if (m.bodyColors) x.worn = { ...x.worn, bodyColor3s: Object.fromEntries(Object.entries(m.bodyColors).map(([k, v]) => [k.endsWith("3") ? k : `${k}3`, String(v).replace("#", "")])) };
    if (c.emoteRequestModels) x.emotes = (await items(c.emoteRequestModels.map((e) => e.assetId))).map((e) => ({ assetId: e.id, assetName: e.name, position: c.emoteRequestModels.find((q) => q.assetId === e.id).position }));
    if (c.thumbnailCustomizationModels) x.thumbs = c.thumbnailCustomizationModels;
    return { success: true };
  }
  const change = (run) => async ({ body }) => { const x = await now(), b = JSON.parse(body || "{}"); x.worn = { ...x.worn, ...await run(b) }; return { success: true, invalidAssets: [], invalidAssetIds: [] }; };
  const outfit = (o) => ({ id: o.id, name: o.name, assets: [...o.w.assets, ...(broken[o.name] ? [{ id: broken[o.name], name: "[ Content Deleted ]", assetType: { id: 47, name: "WaistAccessory" }, currentVersionId: 1 }] : [])], bodyColor3s: o.w.bodyColor3s, scale: o.w.scales, playerAvatarType: o.w.playerAvatarType, outfitType: "Avatar", isEditable: true, universeId: null, moderationStatus: null, bundleId: null, inventoryType: "Outfit" });
  const create = async ({ body }) => { const x = await now(), b = JSON.parse(body || "{}"), d = b.outfitDefinition?.updateOutfitModel ?? b, id = 88_000_000_000 + x.list.length; x.list = [{ id, name: d.name ?? b.name, w: { ...x.worn, bodyColor3s: x.worn.bodyColor3s } }, ...x.list]; return { success: true, id, name: d.name ?? b.name }; };
  return { now, answers: {
    // Roblox takes classic faces off everybody, one by one. Milo still has his: the head that took its place is only for who is signed in
    "https://avatar.roblox.com/v1/avatar-rules": async () => { const r = await ask("https://avatar.roblox.com/v1/avatar-rules"); return { ...r, wearableAssetTypes: [...r.wearableAssetTypes, { id: 18, name: "Face", maxNumber: 1 }] }; },
    "https://avatar.roblox.com/v2/avatar/avatar*": async () => { const x = await now(); return { ...x.worn, defaultShirtApplied: false, defaultPantsApplied: false, emotes: x.emotes }; },
    "https://avatar.roblox.com/v1/avatar": async () => { const x = await now(); return { ...x.worn, defaultShirtApplied: false, defaultPantsApplied: false, emotes: x.emotes }; },
    "https://avatar.roblox.com/v4/avatar*": async ({ method, body }) => method === "GET" ? v4(await now()) : save(JSON.parse(body)),
    "https://avatar.roblox.com/v*/avatar/set-wearing-assets": change(async (b) => ({ assets: await named(b.assets ?? b.assetIds.map((id) => ({ id }))) })),
    "https://avatar.roblox.com/v*/avatar/set-player-avatar-type": change((b) => ({ playerAvatarType: { 1: "R6", 3: "R15" }[b.playerAvatarType] ?? b.playerAvatarType })),
    "https://avatar.roblox.com/v*/avatar/set-scales": change((b) => ({ scales: { ...R1, ...b } })),
    "https://avatar.roblox.com/v*/avatar/set-body-colors": change((b) => ({ bodyColor3s: b })),
    "https://avatar.roblox.com/v*/avatar/redraw-thumbnail": { success: true },
    "https://avatar.roblox.com/v1/emotes*": async () => (await now()).emotes,
    "https://avatar.roblox.com/v1/avatar-inventory*": async ({ url }) => {
      const x = await now(), q = new URL(url).searchParams, kinds = [...q].filter(([k]) => /ItemSubType$/i.test(k)).map(([k, v]) => [q.get(k.replace(/ItemSubType$/i, "ItemType")) ?? "", v]), outfitsAsked = kinds.some(([t]) => /outfit|^2$/i.test(t)), sub = new Set(kinds.map(([, v]) => v));
      const rows = outfitsAsked ? x.list.map((o) => ({ itemId: o.id, itemName: o.name, itemCategory: { itemType: 2, itemSubType: 3 }, availabilityStatus: "Available" }))
        : (await items(/equipped/i.test(q.get("sortOption") ?? "") ? lately : have)).filter((a) => !kinds.length || sub.has(String(a.assetType.id)) || sub.has(a.assetType.name)).map((a) => ({ itemId: a.id, itemName: a.name, itemCategory: { itemType: 1, itemSubType: a.assetType.id }, availabilityStatus: "Available" }));
      return { avatarInventoryItems: rows.map((r, i) => ({ ...r, acquisitionTime: new Date(Date.now() - i * 40 * 3_600_000).toISOString() })), nextPageToken: "" };
    },
    "https://avatar.roblox.com/v*/avatar/users/*/outfits*": async () => ({ data: (await now()).list.map(({ id, name }) => ({ id, name, isEditable: true, outfitType: "Avatar" })), paginationToken: "" }),
    "https://avatar.roblox.com/v*/outfits/create": create,
    "https://avatar.roblox.com/v*/outfits/*": async ({ url, method, body }) => {
      const x = await now(), o = x.list.find((y) => url.includes(`/outfits/${y.id}`));
      if (!o) return undefined;
      if (/\/wear/.test(url)) { x.worn = { ...x.worn, ...o.w }; return { success: true, invalidAssets: [], invalidAssetIds: [] }; }
      if (method !== "GET") { const b = JSON.parse(body || "{}"); if (b.assets ?? b.outfitDefinition) o.w = { ...x.worn }; return { success: true, id: o.id }; }
      const d = outfit(o); return url.includes("/v4/") ? { outfitModel: { ...d, scales: d.scale, bodyColors: Object.fromEntries(PARTS.map((p) => [`${p}Color`, `#${d.bodyColor3s[`${p}Color3`]}`])) }, outfitConfigurations: null } : d;
    },
    "https://avatar.roblox.com/v1/avatar/render*": async ({ body }) => { const b = JSON.parse(body), a = b.avatarDefinition; return done(0, /3d/i.test(b.thumbnailConfig?.thumbnailType) ? await model(a) : await picture(a)); },
    [`https://thumbnails.roblox.com/v1/users/avatar-3d?*${ME.id}*`]: async () => done(ME.id, await model((await now()).worn)),
    [`https://thumbnails.roblox.com/v1/users/avatar?*${ME.id}*`]: async () => ({ data: [done(ME.id, await picture((await now()).worn))] }),
    "https://thumbnails.roblox.com/v1/users/outfits?*": async ({ url, method }) => {
      const x = await now(), u = new URL(url), ids = u.searchParams.get("userOutfitIds").split(",").map(Number), own = new Map(x.list.map((o) => [o.id, o])), real = ids.filter((id) => id < 88_000_000_000), got = new Map();
      if (real.length) { u.searchParams.set("userOutfitIds", real.join()); for (const r of (await ask(decodeURIComponent(u.href))).data) got.set(r.targetId, r); }
      return { data: await Promise.all(ids.map(async (id) => broken[own.get(id)?.name] ? { targetId: id, state: "Blocked", imageUrl: "", version: "TN3" } : got.get(id) ?? done(id, await picture(own.get(id).w)))) };
    },
    "https://thumbnails.roblox.com/v1/batch": async (q) => {
      const list = JSON.parse(q.body), a = await answer({ ...q, download }), mine = list.filter((r) => r.targetId === ME.id && /^Avatar$|FullBody/.test(r.type)), x = await now();
      for (const r of a.data) { const from = list.find((y) => y.requestId === r.requestId) ?? list.find((y) => y.targetId === r.targetId), o = /outfit/i.test(from?.type ?? "") && x.list.find((y) => y.id === r.targetId);
        if (mine.some((y) => y.requestId === r.requestId)) r.imageUrl = await picture(x.worn);
        if (o && broken[o.name]) Object.assign(r, { state: "Blocked", imageUrl: "" }); else if (o && o.id >= 88_000_000_000) Object.assign(r, done(o.id, await picture(o.w)), { errorCode: 0 }); }
      return a;
    },
    "https://assetdelivery.roblox.com/v2/asset*": async ({ url }) => { const f = await fileOf(new URL(url).searchParams.get("id")); return { locations: f ? [{ assetFormat: "source", location: f.to }] : [] }; },
    "https://inventory.roblox.com/v1/users/*/is-owned": true,
    "https://inventory.roblox.com/v2/users/*/inventory/*": { data: [], nextPageCursor: null, previousPageCursor: null },
    "https://premiumfeatures.roblox.com/v1/users/*/subscriptions": { subscriptionProductModel: null },
    "https://apis.roblox.com/subscriptions/v2/user/subscriptions*": { subscriptions: [], nextPageCursor: null },
    "https://apis.roblox.com/look-api/*": { data: [], nextPageCursor: null, nextCursor: null },
    "https://catalog.roblox.com/v1/favorites/*": { data: [], nextPageCursor: null },
  } };
}

// ── the page ──
/** What a scene before this one in the same browser may have left: back to how ROXTRA comes, but in Roblox's own editor. */
const CLEAN = { "avatar.studio": false, "avatar.tools": true, "avatar.studio3d": true, "avatar.gridSearch": true, "avatar.gridFilters": true, "avatar.gridMulti": true, "avatar.quick": true, "avatar.ugcTester": true, "avatar.advanced": true, "avatar.stickyPreview": true, "avatar.wrap": true, "avatar.repair": true, "aved.gizmo": true, "aved.wear": true, "aved.recent": true,
  "avatar.aved": false, "avatar.wearOutfit": false, "avatar.multiEquip": false, "avatar.saveOutfit": false, "avatar.bodyAdvanced": false, "avatar.emotes": false, "avatar.thumbnailCamera": false, "avatar.rotator": false, "avatar.outfitPerGame": false, "avatar.r6NoWarn": false, "avatar.accessoryCap": 20 };
const mine = (name) => `roxtra.${name}@${ME.id}`;
/** `w`: the changes to Milo's world. Everything a scene needs from the browser comes after this. */
const scene = ({ w, settings, store, before, answers, ...rest }) => { const milo = world(w); return { page: "/my/avatar", css: "#chat-container{display:none!important}", answers: { ...answers, ...milo.answers }, ...rest, settings: { ...CLEAN, ...settings }, store: { "rxav.s-moved": true, [mine("gameOutfits")]: {}, [mine("outfitRotator")]: {}, ...store },
  before: async (s) => { hand(s.ctx); s.now = milo.now; await before?.(s); } }; };
const tidy = (scenes) => Object.fromEntries(Object.entries(scenes).map(([id, s]) => [id, scene(s)]));

/** Every picture you can see is there, also inside our own parts of the page. */
const missingPictures = (n) => {
  const all = [], walk = (root) => { for (const e of root.querySelectorAll("*")) { if (e.tagName === "IMG") all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } };
  walk(document);
  const here = all.filter((i) => { const r = i.getBoundingClientRect(); return i.src && r.width > 20 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && i.checkVisibility(); });
  return here.length < n ? [`only ${here.length} pictures`] : here.filter((i) => !(i.complete && i.naturalWidth)).map((i) => i.src.slice(0, 120));
};
const loaded = async (s, least = 3) => { let left = []; for (const end = Date.now() + 40_000; Date.now() < end; await s.wait(250)) { left = await s.page.evaluate(missingPictures, least); if (!left.length) break; } if (left.length) console.log(`  ${s.id}: still missing ${left.slice(0, 4).join(" ")}`); await s.wait(700); };
const card = (name) => `li.item-card:has-text("${name}")`, av = "#rx-av", tabs = "ul#horizontal-tabs > li";
/** Roblox's own editor, drawn, with its items and ROXTRA's tab. */
const editor = async (s) => { await s.page.waitForSelector("ul.item-cards-stackable > li img", T); await s.page.waitForSelector("[data-rx=studio-tab]", T).catch(() => {}); await loaded(s, 8); };
/** The model in one of our parts is drawn, not a waiting bar. */
const solid = async (s, where) => { await s.page.locator(`${where} canvas[data-frames]`).first().waitFor({ state: "visible", ...T }); await s.wait(500); };
/** The ROXTRA tab, open at a pane. */
const pane = async (s, name) => { await editor(s); await s.page.locator("[data-rx=studio-tab]").first().click(); await s.page.locator(tab(name)).first().click(T); await loaded(s); };
/** In "Owned items": loads these kinds, and shows them all together. */
const load = async (s, ...kinds) => { for (const k of [...kinds, "Pick a kind"]) { await s.page.locator(av).getByRole("button", { name: /^Kind/ }).click(T); await s.page.getByRole("option", { name: new RegExp(`^${k}`) }).first().click(T); await s.wait(400); if (k !== "Pick a kind") await s.page.locator(`${av} [data-item]`).first().waitFor(T); await s.wait(500); } };
const frameOf = (s) => s.page.frames().find((f) => f.url().includes("/avatar/page/index.html"));
/** The full editor: the avatar is read and stands there in 3D. */
const full = async (s) => {
  await s.page.waitForSelector("#rx-avapp[data-state=ready]", { state: "attached", ...T });
  for (let i = 0; i < 100 && !frameOf(s); i++) await s.wait(200);
  const f = frameOf(s); await f.getByText("Everything is saved").waitFor(T); await f.waitForFunction(() => performance.getEntriesByName("rx-avatar-shown").length > 0, null, T);
  for (let n = 0; n < 100 && !await f.locator(".main img").evaluateAll((all) => { const i = all.slice(0, 12); return i.length > 5 && i.every((x) => x.complete && x.naturalWidth); }); n++) await s.wait(200);
  await s.wait(1200);
  return f;
};
/** Presses at a place of `target`, moves, and lets go. */
const drag = async (s, target, dx, dy = 0, { ms = 900, x = 0.5, y = 0.5, to = 600, button = "left" } = {}) => {
  const b = await (typeof target === "string" ? s.page.locator(target).first() : target).boundingBox(), from = { x: b.x + b.width * x, y: b.y + b.height * y };
  await s.move(from, to); await s.page.evaluate(() => window.__clip?.down(true)); await s.page.mouse.down({ button }); await s.move({ x: from.x + dx, y: from.y + dy }, ms); await s.page.mouse.up({ button }); await s.page.evaluate(() => window.__clip?.down(false));
};
/** What Milo wears, with `on` more and `off` less. */
const wears = async (s, { on = [], off = [], ...rest } = {}) => { const { worn } = await s.now(); return { ...worn, assets: [...worn.assets.filter((a) => !off.includes(a.id)), ...await items(on)], ...rest }; };
/** The models of these looks are made before the film, so that nobody waits for them in it. */
const warm = async (s, ...looks) => { for (const l of looks) await model(await wears(s, l)); };
/** Scrolls the page until the top of `target` stands `y` under the window's edge. */
const top = async (s, target, y) => { await (typeof target === "string" ? s.page.locator(target).first() : target).evaluate((e, y) => scrollBy({ top: e.getBoundingClientRect().top - y, behavior: "instant" }), y); await s.wait(500); };

const tab = (name) => `${av} [role=tab]:has-text("${name}")`, dialog = (s) => s.page.getByRole("alertdialog"), key = (s, name, where = av, exact = true) => s.page.locator(where).getByRole("button", { name, exact }).first();
/** The window that asks first: its button, as soon as it may be pressed. */
const yes = async (s, name, ms = 700) => { const b = dialog(s).getByRole("button", { name }); await b.waitFor(T); await s.wait(500); await s.move(b, ms); for (let i = 0; i < 60 && !await b.isEnabled(); i++) await s.wait(50); await s.wait(80); await s.press(); };
const page = (x, y, wide) => ({ see: { x, y, width: wide, height: wide / 1.6 }, wide });
/** The whole editor of Roblox; only its right half, where our panes are; the left column. */
const whole = page(366, 56, 974), half = page(650, 100, 700), PLACE = 6516141723;
const word = (s, text) => s.page.locator(av).getByText(text).first().waitFor(T), preview = `${av} [data-rx=preview]`, aside = { x: 1343, y: 330 };
/** The menu that opens under one of Roblox's tabs. */
const under = async (s, name, entry) => { await s.page.locator(tabs, { hasText: name }).first().hover(); await s.wait(500); await s.page.getByText(entry, { exact: true }).first().click(T); await s.wait(1500); };
const slot = '[data-rx-slot="avatar/grid"]';

export default tidy({
  "avatar.studio": { settings: { "avatar.studio": true }, off: false, ...page(300, 56, 900), before: full, async play(s) {
    const f = frameOf(s); await drag(s, f.locator(".canvas"), 220, 0, { y: 0.55, ms: 1100 }); await s.wait(350);
    await s.click(f.locator(".main").filter({ hasText: "Majestic Ice Wings" }).first(), 700); await s.wait(2300);
  } },

  // ── the ROXTRA tab in Roblox's own editor ──
  "avatar.tools": { w: { on: [VALK, SCARF, ICE_WINGS] }, off: false, ...whole, async before(s) { await pane(s, "Outfits"); await s.page.locator(tab("My avatar")).click(); await solid(s, av); await s.page.locator("[data-rx=studio-tab]").first().click(); await s.wait(600); }, async play(s) {
    await s.click("[data-rx=studio-tab]", 800); await solid(s, av); await s.wait(1300); await s.click(tab("Outfits"), 600); await s.wait(1500);
  } },
  "avatar.wearOutfit": { settings: { "avatar.wearOutfit": true }, off: false, ...whole, async before(s) { await pane(s, "Outfits"); await key(s, "Load items and costs").click(); await word(s, /to put on/); await picture((await saved([[107, ""]]))[0].w); await loaded(s); }, async play(s) {
    await s.click(s.page.locator(`${av} [data-outfit="132923261"]`).getByRole("button", { name: "Wear", exact: true }), 800); await yes(s, "Wear it"); await word(s, /You wear/); await s.wait(1700);
  } },
  "avatar.multiEquip": { settings: { "avatar.multiEquip": true }, off: false, ...whole, w: { have: [ICE_WINGS, HORNS, PARROT, SCARF, TAIL, AVIATORS, SHADES, PATCH, GLASSES] }, async before(s) { await pane(s, "Owned items"); await load(s, "Back", "Hat", "Shoulder"); await solid(s, av); await warm(s, { on: [ICE_WINGS] }, { on: [ICE_WINGS, HORNS] }, { on: [ICE_WINGS, HORNS, PARROT] }); await top(s, preview, 24); await loaded(s); }, async play(s) {
    for (const id of [ICE_WINGS, HORNS, PARROT]) { await s.click(s.page.locator(`${av} [data-item="${id}"]`).getByRole("button", { name: "Add to plan" }), 550); await s.wait(1000); } await s.wait(700);
  } },
  "avatar.saveOutfit": { settings: { "avatar.saveOutfit": true }, off: false, ...whole, w: { on: [CAP, SCARF] }, before: async (s) => { await pane(s, "Outfits"); await picture(await wears(s)); }, async play(s) {
    await s.click(s.page.locator(av).getByLabel("Save what you wear as"), 700); await s.type("Winter Milo", 60); await s.click(key(s, "Save as outfit"), 500); await yes(s, "Save as outfit", 500); await s.page.locator(`${av} [data-outfit]:has-text("Winter Milo") img`).waitFor(T); await s.wait(1500);
  } },
  // the sliders and fields stand far below the model, so the clip goes down and up again
  "avatar.bodyAdvanced": { settings: { "avatar.bodyAdvanced": true }, off: false, ...half, async before(s) { await pane(s, "Body"); await solid(s, av); await warm(s, { bodyColor3s: skin("2F80ED") }); await top(s, preview, 112); }, async play(s) {
    const f = s.page.locator(av).getByLabel("All parts"); await s.move(aside, 450); await s.wait(300); const far = Math.round((await f.boundingBox()).y - 330); await s.scroll(far, 800); await s.click(f, 450); await s.type("#2F80ED", 65); await s.move(aside, 400); await s.scroll(-far, 800); await s.wait(1700);
  } },
  "avatar.studio3d": { settings: { "avatar.bodyAdvanced": true, "avatar.studio3d": false }, ...whole, offPatch: { "avatar.studio3d": false }, before: async (s) => { await warm(s, {}); await pane(s, "Body"); }, async play(s) { await s.wait(1000); await s.set({ "avatar.studio3d": true }); await s.page.locator(tab("Outfits")).click(); await s.page.locator(tab("Body")).click(); await solid(s, av); await s.label("On", true); await s.wait(500); await drag(s, `${av} canvas`, 130, 0); await s.wait(600); } },
  "avatar.accessoryCap": { settings: { "avatar.multiEquip": true, "avatar.accessoryCap": 3 }, off: false, ...whole, w: { have: [ICE_WINGS, HORNS, SCARF, PARROT, TAIL, SWORDS, PHONES] }, async before(s) {
    const more = [ICE_WINGS, HORNS, SCARF, PARROT, TAIL, SWORDS, PHONES]; await pane(s, "Owned items"); await load(s, "Back", "Hat", "Shoulder", "Neck", "Waist"); for (const id of more) await s.page.locator(`${av} [data-item="${id}"]`).getByRole("button", { name: "Add to plan" }).click(T);
    await s.page.locator(tab("Wear plan")).click(); await warm(s, ...[1, 4, 7].map((n) => ({ on: more.slice(0, n) }))); await solid(s, av); await top(s, preview, 10); await s.frame(whole.see); await s.label("Limit 3", false); await s.wait(1200);
  }, async play(s) { await s.wait(900); for (const n of [6, 12]) { await s.set({ "avatar.accessoryCap": n }); await s.label(`Limit ${n}`, true); await s.wait(1900); } } },
  "avatar.emotes": { settings: { "avatar.emotes": true }, off: false, ...half, w: { emotes: [HELLO, APPLAUD, SHRUG, GODLIKE, FLOSS] }, before: async (s) => { await pane(s, "Emotes"); await top(s, `${av} [data-slot="6"]`, 112); await loaded(s); }, async play(s) { for (const [id, n] of [[SALUTE, 6], [TILT, 7]]) { await s.click(s.page.locator(`${av} [data-emote="${id}"]`).getByRole("button", { name: `Put in slot ${n}` }), 700); await s.wait(700); } await s.click(key(s, "Review and save"), 600); await yes(s, "Change them", 500); await word(s, "Your emote slots are saved."); await s.wait(1200); } },
  "avatar.thumbnailCamera": { settings: { "avatar.thumbnailCamera": true }, off: false, ...half, async before(s) { await pane(s, "Thumbnail"); await solid(s, av); await s.page.locator(av).getByRole("switch", { name: "Own camera and pose" }).click(); await top(s, preview, 112); await s.wait(800); }, async play(s) {
    const at = (name) => s.page.locator(av).getByRole("slider", { name }); await s.move(aside, 450); await s.wait(300); const far = Math.round((await at("Rotation").boundingBox()).y - 300); await s.scroll(far, 800);
    await drag(s, at("Rotation"), 90, 0, { ms: 700, to: 450 }); await drag(s, at("Distance"), -60, 0, { ms: 600, to: 350, x: 0.25 }); await s.move(aside, 350); await s.scroll(-far, 800); await s.wait(1600);
  } },
  "avatar.rotator": { settings: { "avatar.rotator": true }, off: false, ...page(650, 210, 700), crf: 41, before: (s) => pane(s, "Outfit rotator"), async play(s) { for (const id of [132923261, 131929382, 131929390]) { await s.click(s.page.locator(`${av} [data-outfit="${id}"]`).getByRole("button").first(), 420); await s.wait(120); } await s.click(key(s, "Start rotating"), 550); await yes(s, "Start", 450); await s.wait(1700); } },
  "avatar.outfitPerGame": { page: `/games/${PLACE}/DOORS`, settings: { "avatar.outfitPerGame": true }, store: { [mine("gameOutfits")]: { [PLACE]: { default: 132923261 } } }, off: false, ...page(480, 56, 900), answers: { "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "PlayerChoice" }, "https://games.roblox.com/v1/games/multiget-playability-status*": [{ playabilityStatus: "Playable", isPlayable: true, universeId: 2440500124, unplayableDisplayText: "" }] },
    async before(s) { await s.page.waitForSelector("#game-details-play-button-container button", T); await s.wait(3000); },
    async play(s) { await s.move({ x: 1130, y: 303 }, 800); await s.wait(120); await s.press(); const w = s.page.locator("dialog").filter({ hasText: /outfit/i }); await w.getByText("Robot day").first().waitFor(T); await s.wait(1500); await s.move(w.getByRole("button", { name: "Wear and play" }), 700); await s.wait(900); } },

  // ── editing in 3D in Roblox's own editor ──
  "avatar.aved": { ...page(345, 66, 660), before: editor, async play(s) { await s.wait(1000); await s.on(); await solid(s, "#rx-aved-view"); await s.wait(500); await drag(s, "#rx-aved-view", 140, 0); await s.wait(900); } },
  "aved.gizmo": { settings: { "avatar.aved": true }, off: false, ...page(345, 90, 620), w: { on: [HORNS] }, async before(s) { await editor(s); await solid(s, "#rx-aved-view"); await s.page.locator("#rx-aved-left").getByRole("button", { name: "Adjust Fiery Horns of the Netherworld" }).click(T); await s.page.locator("#rx-aved-view svg [data-axis=Y]").first().waitFor({ state: "attached", ...T }); await s.page.evaluate(() => scrollTo(0, 0)); await s.wait(1200); }, async play(s) { await s.wait(500); await drag(s, "#rx-aved-view svg [data-axis=Y]", 0, -40); await s.wait(1200); } },
  "aved.wear": { settings: { "avatar.aved": true }, ...page(345, 330, 860), w: { on: [HORNS] }, async before(s) { await editor(s); await solid(s, "#rx-aved-view"); await loaded(s); }, async play(s) { await s.wait(900); await s.on(); await s.wait(2600); } },
  "aved.recent": { settings: { "avatar.aved": true }, ...whole, async before(s) { await editor(s); await solid(s, "#rx-aved-view"); await loaded(s); await warm(s, { on: [RED_WINGS] }); }, async play(s) { await s.wait(900); await s.on(); await s.page.locator("#rx-aved-right").getByRole("button", { name: "Crimson Wings" }).waitFor(T); await s.wait(500); await s.click(s.page.locator("#rx-aved-right").getByRole("button", { name: "Crimson Wings" }), 700); await s.wait(2300); } },

  // ── Roblox's own item grid ──
  "avatar.gridSearch": { ...page(650, 184, 700), before: editor, async play(s) { await s.wait(900); await s.on(); const f = s.page.locator(slot).getByRole("searchbox").or(s.page.locator(slot).getByRole("textbox")).first(); await f.waitFor(T); await s.wait(500); await s.click(f, 600); await s.type("wings", 110); await s.wait(1700); } },
  "avatar.gridFilters": { off: false, ...page(650, 184, 700), before: editor, async play(s) { await s.click(s.page.locator(slot).getByRole("button", { name: "Filter" }), 700); await s.wait(600); await s.click(s.page.getByRole("dialog", { name: "Filters" }).getByRole("checkbox", { name: "Limiteds only" }), 650); await s.wait(2000); } },
  "avatar.gridMulti": { ...whole, before: editor, async play(s) { await s.wait(400); await s.click(card("Majestic Ice Wings"), 500); await s.wait(700); await s.click(card("Guitar Backpack"), 500); await s.wait(1100); await s.on(); await s.wait(300); await s.click(card("Majestic Ice Wings"), 500); await s.wait(1900); } },
  "avatar.quick": { ...page(345, 400, 660), before: editor, async play(s) { await s.wait(900); await s.on(); await key(s, "Save as outfit", "#rx-side").waitFor(T); await s.wait(600); await s.click(key(s, "Save as outfit", "#rx-side"), 600); await s.wait(300); await s.type("Everyday 2", 60); await s.click(key(s, "Save", "#rx-side"), 450); await s.wait(1700); } },
  "avatar.ugcTester": { page: `/my/avatar#rx-ugc=${HORNS}`, off: false, ...page(330, 56, 900), async before(s) { await s.page.locator("dialog").getByText("Fiery Horns").first().waitFor(T); await solid(s, "dialog"); await warm(s, { on: [HORNS, RED_WINGS] }); await loaded(s, 2); }, async play(s) { const w = s.page.locator("dialog"); await s.click(w.getByLabel("Item IDs or links"), 600); await s.type(String(RED_WINGS), 60); await s.click(w.getByRole("button", { name: "Add", exact: true }), 450); await w.getByText("Crimson Wings").first().waitFor(T); await s.wait(400); await w.getByText("Building the model").waitFor({ state: "hidden", ...T }); await s.wait(1900); } },
  "avatar.advanced": { settings: { "avatar.quick": false }, ...page(345, 330, 860), before: editor, async play(s) { await s.wait(900); await s.on(); const a = key(s, "Advanced", "#rx-adv"); await a.waitFor(T); await s.wait(400); await s.click(a, 600); await s.wait(500); await s.click(s.page.locator("#rx-adv").getByLabel("Item links or IDs"), 450); await s.type(String(HORNS), 60); await s.click(key(s, "Wear", "#rx-adv"), 450); await s.wait(2200); } },
  "avatar.stickyPreview": { ...whole, before: editor, async play(s) { await s.move({ x: 900, y: 500 }, 400); await s.scroll(520, 900); await s.wait(900); await s.on(); await s.wait(1900); } },
  "avatar.wrap": { ...page(640, 66, 720), before: editor, async play(s) { await s.wait(1200); await s.on(); await s.wait(2000); } },
  "avatar.repair": { ...page(650, 184, 700), w: { broken: { "Green archer": 9_111_111_111 } }, async before(s) { await editor(s); await under(s, "Avatars", "Creations"); await loaded(s); }, async play(s) { await s.wait(1200); await s.on(); await s.page.locator("[data-rx=outfit-repaired]").first().waitFor(T); await s.wait(2000); } },
  "avatar.r6NoWarn": { ...whole, async before(s) { await editor(s); await under(s, "Body", "Scale"); }, async play(s) { const w = ".avatar-type-toggle-scale button[role=switch]"; await s.click(w, 700); await s.wait(1300); await s.page.keyboard.press("Escape"); await s.wait(400); await s.on(); await s.click(w, 600); await s.wait(1800); } },
});
export const lookup = { editor, pane, solid, full, frameOf, loaded, drag, card, model, picture, saved, world: (w) => world(w).answers, CLEAN, hand, items };
