// A look becomes a figure: body, colours, clothes and everything worn, as plain data for the page. Runs in the worker.
import { COLOR_KEYS, type Look, type WAsset } from "../../look/types";
import { makeBody, type Body, type Part, type Ref } from "./body";
import { bake, box, brief } from "./bake";
import { sane } from "./caps";
import type { Clip } from "./clip";
import { forOne, Silent, type AllFiles, type Pixels } from "./files";
import { rgb, stuff, unpacked, wear, type Stuff, type Worn } from "./gear";
import type { Bone, Figure, Frame, Geo, Hang, Img, Piece, Surface } from "./kinds";
import { beside, makeup } from "./makeup";
import { ID, inv, mul, point, scaled, type V3 } from "./math";
import type { Mesh } from "./mesh";
import { ATLAS15, ATLAS6, canvas, difference, lay, over, sheet, type Area } from "./paint";
import { extraBones, faceOf } from "./face";
import { movesOf } from "./moves";
import { area } from "./rig";
import { fileOf, kidOf, list, num, str, within, type CF, type Inst } from "./rbxm";
import { LAYERED } from "./pack";
import { shape } from "./shape";
import { pictures, readBackdrop, sparks, thin, type Spark } from "./sparks";
import { dress, layersOf, shapesOf } from "./wrap";

/** What a picture is opened as: colours multiplied by alpha; not multiplied; as large as it is; and that with its mean colour. */
export type Way = "" | " raw" | " whole" | " back";
export type Kit = AllFiles & { /** a picture the graphics card can take */ picture(ref: Ref, way: Way): Promise<Omit<Img, "key">>; /** opens one that will be asked for */ soon(ref: Ref, way: Way): void; clip(id: number, of: number): Promise<Clip | null> };
export type Told = { /** nobody waits for this figure any more */ over(): boolean; /** before the long work: gives a newer look its turn first */ begin(): Promise<void> };
const WORN = new Set([8, 19, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]), /** What is no piece of the figure, or is put on elsewhere: body parts, pictures on the skin, movements, the background. */ ELSE = new Set([2, 11, 12, 17, 18, 27, 28, 29, 30, 31, 48, 50, 51, 52, 53, 54, 55, 56, 61, 78, 79, 88, 89, 90, 92]), AREAS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"] as const;
/** What Roblox puts on a body without clothes whose torso and legs have about the same colour: the pictures of the shirts and pants avatar.roblox.com/v1/avatar-rules
 *  names, in its order. The owner's number modulo 8 picks both (seen on 12 people's pictures); an avatar of nobody has the first pair. */
const PLAIN = { shirts: [855776101, 855759986, 855766170, 855777285, 855768337, 855779322, 855773572, 855778082], pants: [867813066, 867818313, 867822311, 867826313, 867830078, 867833254, 867838635, 867842477], near: 11.4 };
const ACCESSORY = "avatar_meshpart_accessory", /** How long a finished figure waits for its first movement. */ PATIENCE = 1500, copy = (g: Geo): Geo => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === "string" ? v : v.slice()])) as Geo;
const wrapped = (roots: Inst[]) => [...within(roots)].some((i) => i.cls === "WrapLayer"), /** It has no surface of its own: clothes are painted on it. */ painted = (p: Part) => p.name !== "Head" && p.name !== "HumanoidRootPart" && !p.skin;

export async function makeFigure(look: Look, bg: number | null, files: Kit, have: Set<string>, exact: boolean, who: number, on: Told, move: string | null = "idle"): Promise<Figure> {
  let short = false; const missed = (why: unknown): void => { short ||= why instanceof Silent; }, kit = forOne(files, on.over, missed), lost = new Set<number>(), lose = (id: number) => { lost.add(id); }, kind = (...t: number[]) => look.assets.filter((a) => t.includes(a.assetType.id)), gear = kind(19).length > 0, R15 = look.type !== "R6";

  // ── every file is asked for the moment its name is known, whatever else is still on its way. Where it is used it is waited for, and missed ──
  const clips: Clip[] = [], moving: Promise<void>[] = [], cages = new Map<Ref, number>(); let layered = R15 && look.assets.some((a) => LAYERED.has(a.assetType.id)), smiles = false, mood: [id: number, of: number] | null = null;
  const soon = (ref: Ref | null, way: Way = ""): void => { if (ref !== null && !have.has(`${ref}${way}`) && !have.has(`${ref}${way} tiled`)) kit.soon(ref, way); };
  const sheets = (s: Stuff): void => { soon(s.map, s.mode === "opaque" ? " raw" : ""); for (const r of [s.normal, s.rough, s.metal, s.glow?.mask ?? null]) soon(r, " raw"); };
  const cage = () => layered ? Promise.allSettled([...cages].map(([r, of]) => kit.mesh(r, of))) : null, clip = (id: number, of: number): void => { if (!have.has(`clip ${id}`)) moving.push(kit.clip(id, of).then((c) => { if (c) clips.push(c); })); }, feel = () => { if (smiles && mood) { clip(...mood); mood = null; } };
  const part = (p: Part): void => {
    if (p.name === "HumanoidRootPart") return; if (p.mesh !== null) void kit.mesh(p.mesh, p.of); if (p.cage) { cages.set(p.cage.mesh, p.of); void cage(); }
    if (p.name === "Head") { const smile = () => { smiles = true; feel(); }; if (p.from && kidOf(p.from, "FaceControls")) smile(); else if (p.mesh !== null) kit.mesh(p.mesh, p.of).then((m) => { if (m.facs) smile(); }, () => { /* no head, no face */ }); }
    if (p.from?.cls === "MeshPart" && (p.name === "Head" || p.skin)) sheets(stuff(p.from)); else if (p.name === "Head") soon(p.tex ?? p.face); else for (const r of R15 ? [p.of ? p.tex : null] : [p.under, p.over]) if (r !== null) void kit.pixels(r);
  };
  const standing = makeBody(look, { model: (id, f) => kit.model(id, f), mesh: (r, of) => kit.mesh(r, of), lost: lose, part }), dyes = clothes(look, kit, lose, who, standing.then((b) => [...b.parts.values()].some(painted), () => false));
  const moves = movesOf(look, (id) => kit.model(id), lose, (name, id, of) => { if (name === "mood") { mood = [id, of]; feel(); } else if (name === "tool" ? gear : name === move && !(gear && name === "pose" && !of)) clip(id, of); });
  const wearing = Promise.all(look.assets.filter((a) => WORN.has(a.assetType.id)).map(async (a) => {
    try {
      const roots = await kit.model(a.id, a.assetType.id === 19 ? "" : ACCESSORY), soft = wrapped(roots), what = soft ? null : unpacked(roots); if (what) for (const r of pictures(what.item)) soon(r, " whole");
      for (const s of what?.solids ?? []) { if (typeof s.mesh !== "object") void kit.mesh(s.mesh, a.id); sheets(s.stuff); }
      if (soft && R15) { layered = true; void cage(); await Promise.allSettled(layersOf(roots).flatMap((w) => { sheets(stuff(w.up!)); return shapesOf(w).map((r) => r === null ? r : kit.mesh(r, a.id)); })); } // an R6 body has no layered clothes
      return [{ a, roots, soft }];
    } catch { lose(a.id); return []; }
  }));
  const colours = kind(88, 89, 90).sort((a, b) => Number(a.meta?.["order"] ?? 0) - Number(b.meta?.["order"] ?? 0)), makeups = Promise.all(colours.map(async (a) => {
    try {
      const d = [...within(await kit.model(a.id))].find((i) => i.cls === "Decal"); if (!(await standing).parts.get("Head")!.cage) return [];
      if (d) { const w = kidOf(d, "WrapTextureTransfer"), ref = w && fileOf(str(w, "ReferenceCageMeshContent")); soon(fileOf(str(d, "Texture"))); if (ref) void kit.mesh(ref, a.id); return [{ a, d, w, ref }]; }
    } catch { /* named below */ } lose(a.id); return [];
  }));
  const back = bg === null ? null : kit.model(bg).then(readBackdrop).catch(() => null).then((b) => { if (b) soon(b.image, " back"); else lose(bg); return b; });

  const body = await standing; body.parts.forEach(part); if (colours.length && body.parts.get("Head")!.cage) void kit.mesh(body.parts.get("Head")!.cage!.mesh, body.parts.get("Head")!.of);
  const geos = new Map<string, Geo>(), images = new Map<string, Promise<Img | null>>(), pieces: Piece[] = [], hangs = new Map<number, Hang>(), names = new Map<string, number>(), bones: Bone[] = [], frames: Frame[] = [];
  for (const [name, up, c0, c1] of [["HumanoidRootPart", "", ID, ID] as const, ...body.joints.map((j) => [j.child, j.up, j.c0, j.c1] as const)]) { names.set(name, bones.length); bones.push({ name, up: names.get(up) ?? -1, c0, c1, at: body.parts.get(name)!.cf }); }
  const tones = COLOR_KEYS.map((k) => rgb(look.colors?.[k] ?? "A3A2A5"));
  for (const p of body.parts.values()) frames.push({ bone: names.get(p.name)!, at: ID, size: p.size });
  const frameOf = new Map<Inst, Frame>();
  /** False when a part of it stands nowhere: the picture's camera looks at all of them. */
  const framed = (w: Worn, root: CF): boolean => {
    const all = w.all.map((p) => ({ bone: names.get(w.bone)!, at: mul(w.place, mul(root, list(p, "CFrame", ID))), size: list(p, "Size", [1, 1, 1]).slice(0, 3) as V3 })), ok = all.every((f) => f.at.every(Number.isFinite) && sane(...f.at.slice(0, 3), ...f.size.map((v) => v / 2)));
    if (ok) { frames.push(...all); w.all.forEach((p, i) => frameOf.set(p, all[i]!)); } return ok;
  };
  /** A picture by its key. One that can't be had is left away, and its item is named. */
  const image = (ref: Ref | null, id: number, way: Way = "", uv: Float32Array | null = null): string | null => {
    if (ref === null) return null;
    const key = `${ref}${way}${uv?.some((v) => v < -0.01 || v > 1.01) ? " tiled" : ""}`; if (!have.has(key) && !images.has(key)) images.set(key, kit.picture(ref, way).then((p) => ({ key, ...p }), (why: unknown) => { missed(why); if (id) lost.add(id); return null; }));
    return key;
  };
  const surface = (s: Stuff, id: number, uv: Float32Array): Surface => ({ ...s, map: image(s.map, id, s.mode === "opaque" ? " raw" : "", uv), normal: image(s.normal, id, " raw", uv), rough: image(s.rough, id, " raw", uv), metal: image(s.metal, id, " raw", uv), glow: s.glow && { ...s.glow, mask: image(s.glow.mask, id, " raw", uv) } });

  // ── the body: every part without a surface of its own is one mesh with one painted picture ──
  const meshOf = async (p: Part): Promise<Mesh | null> => { if (p.mesh === null) return null; try { const m = await kit.mesh(p.mesh, p.of), b = box(m.pos, p.fit); if (sane(...b.lo, ...b.hi)) return m; } catch { /* named below */ } if (p.of) lost.add(p.of); return null; };
  const parts = [...body.parts.values()].filter((p) => p.name !== "HumanoidRootPart"), meshes = new Map(await Promise.all(parts.map(async (p) => [p.name, await meshOf(p)] as const)));
  for (const p of parts) { const m = meshes.get(p.name); if (m?.bones.length) extraBones(p, m, names, bones); }
  const headMesh = meshes.get("Head"), face = headMesh ? faceOf(body.parts.get("Head")!, headMesh, names) : null;
  const shapeKey = parts.map((p) => `${meshes.get(p.name) ? p.mesh : "missing"}*${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}`).join("|"), skinny = parts.filter((p) => meshes.get(p.name) && painted(p)), A = body.type === "R15" ? ATLAS15 : ATLAS6;
  const uvOf = (p: Part): [number, number, number, number] => { if (body.type === "R6") return [0, 0, 1, 1]; const [x, y, w, h] = ATLAS15[area(p.name) as "torso"] as Area; return [x / A.w, y / A.h, w / A.w, h / A.h]; };
  const add = (g: Geo) => { if (!have.has(g.key)) geos.set(g.key, g); };

  // ── soft clothes, and the skin nobody sees under them ──
  const worn = (await wearing).flat(); await cage(); await on.begin();
  const { pieces: cloth, skin } = await dress(worn.filter((w) => w.soft).map((w) => w.a), body, kit, names, lose, exact);
  for (const c of cloth) { add(have.has(c.geo.key) ? c.geo : copy(c.geo)); pieces.push({ id: c.id, geo: c.geo.key, bone: -1, place: ID, onHead: c.onHead, skin: surface(stuff(c.part), c.id, c.geo.uv) }); }
  kit.now(0); const seen = (p: Part): Mesh => skin.get(p.name) ?? meshes.get(p.name)!, under = skin.size ? ` under ${brief(cloth.map((c) => c.geo.key).join())}` : "";

  if (skinny.length) {
    const g = bake(`body ${shapeKey}${under}`, skinny.map((p) => ({ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: uvOf(p), area: AREAS.indexOf(area(p.name)) })), names);
    add(g);
    const paint = await painting(await dyes, body, meshes, skinny, kit, lose, have, images);
    pieces.push({ id: 0, geo: g.key, bone: -1, place: ID, skin: { map: paint, mode: "over", tone: "body", by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false } });
  }
  for (const p of parts) if (meshes.get(p.name) && (p.name === "Head" || p.skin)) {
    const g = bake(`${p.mesh} ${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}${under}`, [{ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: [0, 0, 1, 1], area: 0 }], names);
    add(g);
    const own = p.from?.cls === "MeshPart" ? stuff(p.from) : null, tone = tones[AREAS.indexOf(area(p.name))]!, bare: Omit<Surface, "map"> = { mode: "over", tone, by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false };
    pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, onHead: p.name === "Head", skin: own ? { ...surface(own, p.of, g.uv), tone } : { ...bare, map: image(p.tex ?? p.face, p.of, "", g.uv) } });
    if (p.tex !== null && p.face !== null) pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, skin: { ...bare, map: image(p.face, 0, "", g.uv), mode: "holes" }, onSkin: true });
  }

  // ── makeup, from the lowest order up ──
  const H = body.parts.get("Head")!;
  if (colours.length && headMesh && H.cage) try {
    const cage = await kit.mesh(H.cage.mesh, H.of); kit.now(H.of); const by = beside(headMesh, H.fit, cage, mul(scaled(...H.stretch), H.cage.origin));
    for (const { a, d, w, ref } of (await makeups).flat()) {
      const only = ref ? await kit.mesh(ref, a.id).catch(() => null) : null; kit.now(a.id); const m = makeup(seen(H), by, cage, only, w ? list(w, "UVMinBound", []) : null, w ? list(w, "UVMaxBound", []) : null);
      const g = bake(`makeup ${a.id}${ref && !only ? " everywhere" : ""} ${brief(shapeKey)}${under}`, [{ mesh: m, to: mul(H.cf, H.fit), bone: names.get("Head")!, uv: [0, 0, 1, 1], area: 0 }], names); if (!m.idx.length) { lost.add(a.id); continue; } add(g);
      pieces.push({ id: a.id, geo: g.key, bone: -1, place: ID, onSkin: true, skin: { map: image(fileOf(str(d, "Texture")), a.id), mode: "holes", tone: [1, 1, 1], by: list(d, "Color3", [1, 1, 1]).slice(0, 3) as V3, normal: null, rough: null, metal: null, glow: null, alpha: 1 - num(d, "Transparency"), shine: 0, neon: false, double: false } });
    }
  } catch { for (const a of colours) lost.add(a.id); }

  // ── hard things, and what they give off ──
  const glows: Spark[] = [];
  await Promise.all(worn.map(async ({ a, roots, soft }) => {
    if (soft && lost.has(a.id)) return; kit.now(a.id); let w: Worn | null; try { w = wear(a, roots, body); } catch { w = null; } if (w && !(soft && w.loose) && !framed(w, inv(list(w.root, "CFrame", ID)))) w = null; if (soft) return;
    if (!w) { lost.add(a.id); return; }
    const root = inv(list(w.root, "CFrame", ID)), bone = names.get(w.bone)!, at = body.parts.get(w.bone)!.cf; let hang: Hang | null = null; glows.push(...sparks(a.id, w.root, w.item, bone, w.place));
    for (const s of w.solids) {
      const key = typeof s.mesh === "object" ? s.mesh.shape : `m ${s.mesh}`; let m: Mesh; try { m = typeof s.mesh === "object" ? shape(s.mesh.shape) : await kit.mesh(s.mesh, a.id); } catch { lost.add(a.id); continue; }
      const place = mul(mul(w.place, mul(root, list(s.part, "CFrame", ID))), s.fit), b = box(m.pos, mul(at, place)); if (!sane(...b.lo, ...b.hi)) { lost.add(a.id); continue; }
      // on R15 Roblox turns a hat's old handle into a part as big as its mesh; on R6, and for gear, the handle's own size counts (measured, at rest and posed)
      if (body.type === "R15" && w.item.cls !== "Tool" && s.part.cls !== "MeshPart" && typeof s.mesh !== "object") { const { lo, hi } = box(m.pos, ID); Object.assign(frameOf.get(s.part)!, { at: [...point(place, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), ...place.slice(3)], size: hi.map((v, i) => v - lo[i]!) }); }
      if (!have.has(key)) add({ key, pos: m.pos, nor: m.nor, uv: m.uv, idx: m.idx, ...(m.col ? { col: m.col } : {}), ...(m.tan ? { tan: new Float32Array(m.tan).map((v) => v / 127) } : {}) });
      if (!hang || s.part === w.root) hang = { bone, at: [...point(inv(at), (b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2), ...w.at.slice(3)], long: Math.max(1, b.hi.reduce((n, v, i) => n + v - b.lo[i]!, 0) / 3) };
      pieces.push({ id: a.id, geo: key, bone, place, skin: surface(s.stuff, a.id, m.uv) });
    }
    if (hang) hangs.set(a.id, hang);
  }));

  for (const a of look.assets) if (!WORN.has(a.assetType.id) && !ELSE.has(a.assetType.id)) lost.add(a.id); // Roblox may think of new kinds
  const given = thin(glows), sky = await back, wall = sky && image(sky.image, bg!, " back"); for (const s of given) if ("map" in s && typeof s.map === "number") image(s.map, 0, " whole");
  const drawn = (await Promise.all(images.values())).filter((i) => i !== null);
  const table = await moves; await Promise.race([Promise.allSettled(moving), new Promise((ok) => { setTimeout(ok, PATIENCE); })]); // one that comes later is asked for by the page
  const armed = look.assets.some((a) => a.assetType.id === 19 && hangs.has(a.id)); if (armed && !kind(51, 56).length) delete table["pose"]; // in Roblox's pictures who holds something takes the pose of a worn idle, but never Roblox's own
  return { type: body.type, bones, geos: [...geos.values()], images: drawn, pieces, hangs: [...hangs], tones, hip: body.hip, moves: table, face, calm: look.assets.some((a) => a.assetType.id === 79 && a.meta?.["staticFacialAnimation"] === true), armed, frames, clips: [...clips], sparks: given, back: wall && !lost.has(bg!) ? { image: wall, tint: sky!.tint } : null, lost: [...look.assets.flatMap((a) => lost.has(a.id) ? a.id : []), ...(bg !== null && lost.has(bg) ? [bg] : [])], short };
}

type Dye = { ref: Ref; id: number } | null;
/** Where the pieces of a shirt or pants picture lie on the body: torso, left and right on R15, shirt and pants on R6. */
const cuts = (kit: Kit, type: string | null) => Promise.all((type === "R6" ? ["CompositShirtTemplate", "CompositPantsTemplate"] : ["R15CompositTorsoBase", "R15CompositLeftArmBase", "R15CompositRightArmBase"]).map((n) => kit.mesh(`avatar/compositing/${n}.mesh`)));
/** The pictures of the worn clothes, or of those Roblox puts on a bare body; asked for early when they are of `use`. */
async function clothes(look: Look, kit: Kit, lose: (id: number) => void, who: number, use: Promise<boolean>): Promise<Dye[]> {
  const worn = (t: number) => look.assets.filter((a) => a.assetType.id === t).at(-1), c = look.colors && COLOR_KEYS.map((k) => rgb(look.colors![k])), dye = (ref: Ref, id: number, cut = true): Dye => { void use.then((yes) => { if (!yes) return; void kit.pixels(ref); if (cut) void cuts(kit, look.type).catch(() => { /* asked again where it is used */ }); }); return { ref, id }; };
  const template = async (a: WAsset | undefined, cls: string, prop: string): Promise<Dye> => {
    if (!a) return null; try { const i = [...within(await kit.model(a.id))].find((x) => x.cls === cls), ref = i ? fileOf(str(i, prop)) : null; if (ref !== null) return dye(ref, a.id, cls !== "ShirtGraphic"); } catch { /* named below */ }
    lose(a.id); return null;
  };
  const bare = !worn(11) && !worn(12) && !!c && (difference(c[1]!, c[4]!) < PLAIN.near || difference(c[1]!, c[5]!) < PLAIN.near);
  return Promise.all([bare ? dye(PLAIN.pants[who % 8]!, 0) : template(worn(12), "Pants", "PantsTemplate"), bare ? dye(PLAIN.shirts[who % 8]!, 0) : template(worn(11), "Shirt", "ShirtTemplate"), template(worn(2), "ShirtGraphic", "Graphic")]);
}
/** Paints them and the body parts' own pictures on the body, and gives the key of the painting; null: nothing is painted. One that lacks a picture says so in its key, so it never passes for the whole one. */
async function painting([pants, shirt, tee]: Dye[], body: Body, meshes: Map<string, Mesh | null>, parts: Part[], kit: Kit, lose: (id: number) => void, have: Set<string>, images: Map<string, Promise<Img | null>>): Promise<string | null> {
  const own = parts.filter((p) => p.tex !== null && p.of || p.under || p.over); if (!pants && !shirt && !tee && !own.length) return null;
  const R15 = body.type === "R15", whole = `paint ${body.type} ${pants?.ref} ${shirt?.ref} ${tee?.ref} ${own.map((p) => `${p.name}:${R15 ? p.mesh : ""}:${p.tex}:${p.under}:${p.over}`)}`; if (have.has(whole)) return whole;
  const lacks: Ref[] = [], name = () => lacks.length ? `${whole} without ${lacks}` : whole, miss = (what: Ref, id: number) => { lacks.push(what); if (id) lose(id); return null; };
  const get = async (ref: Ref | null | undefined, id: number) => { if (ref === null || ref === undefined) return null; try { return await kit.pixels(ref); } catch { return miss(ref, id); } };
  const [p, s, t, ...rest] = await Promise.all([get(pants?.ref, pants?.id ?? 0), get(shirt?.ref, shirt?.id ?? 0), get(tee?.ref, tee?.id ?? 0), ...own.map((x) => get(R15 ? x.tex : x.under, x.of)), ...own.map((x) => R15 ? null : get(x.over, x.of))]); if (have.has(name())) return name();
  const A = R15 ? ATLAS15 : ATLAS6, k = t || rest.some(Boolean) ? 2 : 1, on = canvas(A.w, A.h, k), [one, two, three] = p || s ? await cuts(kit, body.type) : [];
  const lies = (x: Part, area: Area, q: Pixels | null | undefined) => { const m = meshes.get(x.name); if (m && q) { kit.now(x.of); if (!over(on, area, m, q)) miss(x.name, x.of); } };
  if (R15) {
    if (p) { lay(on, ATLAS15.torso, one!, p); lay(on, ATLAS15.leftLeg, two!, p); lay(on, ATLAS15.rightLeg, three!, p); }
    if (s) { lay(on, ATLAS15.torso, one!, s); lay(on, ATLAS15.leftArm, two!, s); lay(on, ATLAS15.rightArm, three!, s); }
    if (t) sheet(on, [2, 74, 128, 128], t);
    own.forEach((x, i) => lies(x, ATLAS15[area(x.name) as "torso"], rest[i]));
  } else {
    const full: Area = [0, 0, A.w, A.h];
    own.forEach((x, i) => lies(x, full, rest[i]));
    if (p) lay(on, full, two!, p); if (s) lay(on, full, one!, s); if (t) sheet(on, [32, 64, 128, 128], t, true);
    own.forEach((x, i) => lies(x, full, rest[own.length + i]));
  }
  images.set(name(), Promise.resolve({ key: name(), w: on.w, h: on.h, data: new Uint8Array(on.data.buffer) })); return name();
}
