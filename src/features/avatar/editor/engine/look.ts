// A look becomes a figure: body, colours, clothes and everything worn, as plain data for the page. Runs in the worker.
import { COLOR_KEYS, type Look, type WAsset } from "../../look/types";
import { makeBody, type Body, type Part, type Ref } from "./body";
import { bake, box, brief } from "./bake";
import { CAP, sane } from "./caps";
import type { AllFiles, Pixels } from "./files";
import { rgb, stuff, wear, type Stuff, type Worn } from "./gear";
import type { Bone, Figure, Frame, Geo, Hang, Img, Piece, Surface } from "./kinds";
import { beside, makeup } from "./makeup";
import { ID, inv, mul, point, scaled, type V3 } from "./math";
import type { Mesh } from "./mesh";
import { ATLAS15, ATLAS6, canvas, difference, lay, over, sheet, type Area } from "./paint";
import { extraBones, faceOf } from "./face";
import { movesOf } from "./moves";
import { area } from "./rig";
import { fileOf, kidOf, list, num, str, within, type CF, type Inst } from "./rbxm";
import { shape } from "./shape";
import { readBackdrop, sparks, thin, type Spark } from "./sparks";
import { dress } from "./wrap";

export type Kit = AllFiles & { /** a picture the graphics card can take; `raw`: colours not multiplied by alpha */ picture(ref: Ref, raw: boolean): Promise<Omit<Img, "key">> };
const WORN = new Set([8, 19, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]), /** What is no piece of the figure, or is put on elsewhere: body parts, pictures on the skin, movements, the background. */ ELSE = new Set([2, 11, 12, 17, 18, 27, 28, 29, 30, 31, 48, 50, 51, 52, 53, 54, 55, 56, 61, 78, 79, 88, 89, 90, 92]), AREAS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"] as const, COMP = "avatar/compositing/";
/** What Roblox puts on a body without clothes whose torso and legs have about the same colour: the pictures of the shirts and pants avatar.roblox.com/v1/avatar-rules
 *  names, in its order. The owner's number modulo 8 picks both (seen on 12 people's pictures); an avatar of nobody has the first pair. */
const PLAIN = { shirts: [855776101, 855759986, 855766170, 855777285, 855768337, 855779322, 855773572, 855778082], pants: [867813066, 867818313, 867822311, 867826313, 867830078, 867833254, 867838635, 867842477], near: 11.4 };
const ACCESSORY = "avatar_meshpart_accessory", copy = (g: Geo): Geo => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === "string" ? v : v.slice()])) as Geo;
const wrapped = (roots: Inst[]) => [...within(roots)].some((i) => i.cls === "WrapLayer");

export async function makeFigure(look: Look, bg: number | null, kit: Kit, have: Set<string>, exact: boolean, who: number): Promise<Figure> {
  const lost = new Set<number>(), body = await makeBody(look, { model: (id, f) => kit.model(id, f), lost: (id) => { lost.add(id); } });
  const geos = new Map<string, Geo>(), images = new Map<string, Promise<Img | null>>(), pieces: Piece[] = [], hangs = new Map<number, Hang>(), names = new Map<string, number>(), bones: Bone[] = [], frames: Frame[] = [];
  for (const [name, up, c0, c1] of [["HumanoidRootPart", "", ID, ID] as const, ...body.joints.map((j) => [j.child, j.up, j.c0, j.c1] as const)]) { names.set(name, bones.length); bones.push({ name, up: names.get(up) ?? -1, c0, c1, at: body.parts.get(name)!.cf }); }
  const tones = COLOR_KEYS.map((k) => rgb(look.colors?.[k] ?? "A3A2A5"));
  for (const p of body.parts.values()) frames.push({ bone: names.get(p.name)!, at: ID, size: p.size });
  /** False when a part of it stands nowhere: the picture's camera looks at all of them. */
  const framed = (w: Worn, root: CF): boolean => {
    const all = w.all.map((p) => ({ bone: names.get(w.bone)!, at: mul(w.place, mul(root, list(p, "CFrame", ID))), size: list(p, "Size", [1, 1, 1]).slice(0, 3) as V3 })), ok = all.every((f) => f.at.every(Number.isFinite) && sane(...f.at.slice(0, 3), ...f.size.map((v) => v / 2)));
    if (ok) frames.push(...all); return ok;
  };
  /** A picture by its key. One that can't be had is left away, and its item is named. */
  const image = (ref: Ref | null, id: number, raw = false, uv: Float32Array | null = null): string | null => {
    if (ref === null) return null;
    const key = `${ref}${raw ? " raw" : ""}${uv?.some((v) => v < -0.01 || v > 1.01) ? " tiled" : ""}`; if (!have.has(key) && !images.has(key)) images.set(key, kit.picture(ref, raw).then((p) => ({ key, ...p }), () => { if (id) lost.add(id); return null; }));
    return key;
  };
  const surface = (s: Stuff, id: number, uv: Float32Array): Surface => ({ ...s, map: image(s.map, id, s.mode === "opaque", uv), normal: image(s.normal, id, true, uv), rough: image(s.rough, id, true, uv), metal: image(s.metal, id, true, uv), glow: s.glow && { ...s.glow, mask: image(s.glow.mask, id, true, uv) } });

  // ── the body: every part without a surface of its own is one mesh with one painted picture ──
  const meshOf = async (p: Part): Promise<Mesh | null> => { if (p.mesh === null) return null; try { const m = await kit.mesh(p.mesh, p.of), b = box(m.pos, p.fit); if (sane(...b.lo, ...b.hi)) return m; } catch { /* named below */ } if (p.of) lost.add(p.of); return null; };
  const parts = [...body.parts.values()].filter((p) => p.name !== "HumanoidRootPart"), meshes = new Map(await Promise.all(parts.map(async (p) => [p.name, await meshOf(p)] as const)));
  for (const p of parts) { const m = meshes.get(p.name); if (m?.bones.length) extraBones(p, m, names, bones); }
  const headMesh = meshes.get("Head"), face = headMesh ? faceOf(body.parts.get("Head")!, headMesh, names) : null, moves = movesOf(look, (id) => kit.model(id), (id) => { lost.add(id); });
  void moves.then((m) => { for (const [n, type] of [["idle", 51], ["mood", 78]] as const) if (m[n]?.[0]) void kit.model(m[n][0][0], "", look.assets.find((a) => a.assetType.id === type)?.id).catch(() => {}); }); // the page asks for these first
  const shapeKey = parts.map((p) => `${p.mesh}*${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}`).join("|"), skinny = parts.filter((p) => meshes.get(p.name) && p.name !== "Head" && !p.skin), A = body.type === "R15" ? ATLAS15 : ATLAS6;
  const uvOf = (p: Part): [number, number, number, number] => { if (body.type === "R6") return [0, 0, 1, 1]; const [x, y, w, h] = ATLAS15[area(p.name) as "torso"] as Area; return [x / A.w, y / A.h, w / A.w, h / A.h]; };
  const add = (g: Geo) => { if (!have.has(g.key)) geos.set(g.key, g); };

  // ── soft clothes, and the skin nobody sees under them ──
  const worn = (await Promise.all(look.assets.filter((a) => WORN.has(a.assetType.id)).map(async (a) => { try { const roots = await kit.model(a.id, a.assetType.id === 19 ? "" : ACCESSORY); return [{ a, roots, soft: wrapped(roots) }]; } catch { lost.add(a.id); return []; } }))).flat();
  const { pieces: cloth, skin } = await dress(worn.filter((w) => w.soft).map((w) => w.a), body, kit, names, (id) => { lost.add(id); }, exact);
  for (const c of cloth) { add(have.has(c.geo.key) ? c.geo : copy(c.geo)); pieces.push({ id: c.id, geo: c.geo.key, bone: -1, place: ID, onHead: c.onHead, skin: surface(stuff(c.part), c.id, c.geo.uv) }); }
  kit.now(0); const seen = (p: Part): Mesh => skin.get(p.name) ?? meshes.get(p.name)!, under = skin.size ? ` under ${brief(cloth.map((c) => c.geo.key).join())}` : "";

  if (skinny.length) {
    const g = bake(`body ${shapeKey}${under}`, skinny.map((p) => ({ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: uvOf(p), area: AREAS.indexOf(area(p.name)) })), names);
    add(g);
    const paint = await clothes(look, body, meshes, skinny, kit, lost, who);
    if (paint && !have.has(paint.key)) images.set(paint.key, paint.make());
    pieces.push({ id: 0, geo: g.key, bone: -1, place: ID, skin: { map: paint?.key ?? null, mode: "over", tone: "body", by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false } });
  }
  for (const p of parts) if (meshes.get(p.name) && (p.name === "Head" || p.skin)) {
    const g = bake(`${p.mesh} ${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}${under}`, [{ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: [0, 0, 1, 1], area: 0 }], names);
    add(g);
    const own = p.from?.cls === "MeshPart" ? stuff(p.from) : null, tone = tones[AREAS.indexOf(area(p.name))]!, bare: Surface = { map: image(p.tex ?? p.face, p.of, false, g.uv), mode: "over", tone, by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false };
    pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, onHead: p.name === "Head", skin: own ? { ...surface(own, p.of, g.uv), tone } : bare });
    if (p.tex !== null && p.face !== null) pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, skin: { ...bare, map: image(p.face, 0, false, g.uv), mode: "holes" }, onSkin: true });
  }

  // ── makeup, from the lowest order up ──
  const colours = look.assets.filter((a) => a.assetType.id >= 88 && a.assetType.id <= 90).sort((a, b) => Number(a.meta?.["order"] ?? 0) - Number(b.meta?.["order"] ?? 0)), H = body.parts.get("Head")!;
  if (colours.length && headMesh && H.cage) try {
    const cage = await kit.mesh(H.cage.mesh, H.of); kit.now(H.of); const by = beside(headMesh, H.fit, cage, mul(scaled(...H.stretch), H.cage.origin));
    for (const [d, a] of (await Promise.all(colours.map(async (a) => { try { const d = [...within(await kit.model(a.id))].find((i) => i.cls === "Decal"); if (d) return [[d, a] as const]; } catch { /* named below */ } lost.add(a.id); return []; }))).flat()) {
      const w = kidOf(d, "WrapTextureTransfer"), ref = w && fileOf(str(w, "ReferenceCageMeshContent")), only = ref ? await kit.mesh(ref, a.id).catch(() => null) : null; kit.now(a.id); const m = makeup(seen(H), by, cage, only, w ? list(w, "UVMinBound", []) : null, w ? list(w, "UVMaxBound", []) : null);
      const g = bake(`makeup ${a.id} ${brief(shapeKey)}${under}`, [{ mesh: m, to: mul(H.cf, H.fit), bone: names.get("Head")!, uv: [0, 0, 1, 1], area: 0 }], names); if (!m.idx.length) { lost.add(a.id); continue; } add(g);
      pieces.push({ id: a.id, geo: g.key, bone: -1, place: ID, onSkin: true, skin: { map: image(fileOf(str(d, "Texture")), a.id), mode: "holes", tone: [1, 1, 1], by: list(d, "Color3", [1, 1, 1]).slice(0, 3) as V3, normal: null, rough: null, metal: null, glow: null, alpha: 1 - num(d, "Transparency"), shine: 0, neon: false, double: false } });
    }
  } catch { for (const a of colours) lost.add(a.id); }

  // ── hard things, and what they give off ──
  const glows: Spark[] = [], back = bg === null ? null : kit.model(bg).then(readBackdrop).catch(() => null).then((b) => { if (!b) lost.add(bg); return b; });
  await Promise.all(worn.map(async ({ a, roots, soft }) => {
    if (soft && lost.has(a.id)) return; kit.now(a.id); let w: Worn | null; try { w = wear(a, roots, body); } catch { w = null; } if (w && !(soft && w.loose) && !framed(w, inv(list(w.root, "CFrame", ID)))) w = null; if (soft) return;
    if (!w) { lost.add(a.id); return; }
    const root = inv(list(w.root, "CFrame", ID)), bone = names.get(w.bone)!, at = body.parts.get(w.bone)!.cf; let hang: Hang | null = null; glows.push(...sparks(a.id, w.root, w.item, bone, w.place));
    for (const s of w.solids) {
      const key = typeof s.mesh === "object" ? s.mesh.shape : `m ${s.mesh}`; let m: Mesh; try { m = typeof s.mesh === "object" ? shape(s.mesh.shape) : await kit.mesh(s.mesh, a.id); } catch { lost.add(a.id); continue; }
      const place = mul(mul(w.place, mul(root, list(s.part, "CFrame", ID))), s.fit), b = box(m.pos, mul(at, place)); if (!sane(...b.lo, ...b.hi)) { lost.add(a.id); continue; }
      add({ key, pos: m.pos, nor: m.nor, uv: m.uv, idx: m.idx, ...(m.col ? { col: m.col } : {}), ...(m.tan ? { tan: Float32Array.from(m.tan, (v) => v / 127) } : {}) });
      if (!hang || s.part === w.root) hang = { bone, at: [...point(inv(at), (b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2), ...w.at.slice(3)], long: Math.max(1, b.hi.reduce((n, v, i) => n + v - b.lo[i]!, 0) / 3) };
      pieces.push({ id: a.id, geo: key, bone, place, skin: surface(s.stuff, a.id, m.uv) });
    }
    if (hang) hangs.set(a.id, hang);
  }));

  for (const a of look.assets) if (!WORN.has(a.assetType.id) && !ELSE.has(a.assetType.id)) lost.add(a.id); // Roblox may think of new kinds
  const drawn = (await Promise.all(images.values())).filter((i) => i !== null);
  return { type: body.type, bones, geos: [...geos.values()], images: drawn, pieces, hangs: [...hangs], tones, hip: body.hip, moves: await moves, face, calm: look.assets.some((a) => a.assetType.id === 79 && a.meta?.["staticFacialAnimation"] === true), armed: look.assets.some((a) => a.assetType.id === 19 && hangs.has(a.id)), frames, sparks: thin(glows), back: await back, lost: [...look.assets.flatMap((a) => lost.has(a.id) ? a.id : []), ...(bg !== null && lost.has(bg) ? [bg] : [])] };
}

/** What is painted on the body: nothing, or a key and how to make the picture. */
async function clothes(look: Look, body: Body, meshes: Map<string, Mesh | null>, parts: Part[], kit: Kit, lost: Set<number>, who: number): Promise<{ key: string; make(): Promise<Img | null> } | null> {
  const worn = (t: number) => look.assets.filter((a) => a.assetType.id === t).at(-1), c = look.colors && COLOR_KEYS.map((k) => rgb(look.colors![k]));
  const template = async (a: WAsset | undefined, cls: string, prop: string): Promise<{ ref: Ref; id: number } | null> => {
    if (!a) return null; try { const i = [...within(await kit.model(a.id))].find((x) => x.cls === cls), ref = i ? fileOf(str(i, prop)) : null; if (ref !== null) return { ref, id: a.id }; } catch { /* named below */ }
    lost.add(a.id); return null;
  };
  let [pants, shirt, tee] = await Promise.all([template(worn(12), "Pants", "PantsTemplate"), template(worn(11), "Shirt", "ShirtTemplate"), template(worn(2), "ShirtGraphic", "Graphic")]);
  if (!worn(11) && !worn(12) && c && (difference(c[1]!, c[4]!) < PLAIN.near || difference(c[1]!, c[5]!) < PLAIN.near)) { shirt = { ref: PLAIN.shirts[who % 8]!, id: 0 }; pants = { ref: PLAIN.pants[who % 8]!, id: 0 }; }
  const own = parts.filter((p) => p.tex !== null && p.of || p.under || p.over); if (!pants && !shirt && !tee && !own.length) return null;
  const R15 = body.type === "R15", key = `paint ${body.type} ${pants?.ref} ${shirt?.ref} ${tee?.ref} ${own.map((p) => `${p.name}:${R15 ? p.mesh : ""}:${p.tex}:${p.under}:${p.over}`)}`;
  return { key, make: async () => {
    const get = async (ref: Ref | null | undefined, id: number) => { if (ref === null || ref === undefined) return null; try { return await kit.pixels(ref); } catch { if (id) lost.add(id); return null; } };
    const [p, s, t, ...rest] = await Promise.all([get(pants?.ref, pants?.id ?? 0), get(shirt?.ref, shirt?.id ?? 0), get(tee?.ref, tee?.id ?? 0), ...own.map((x) => get(R15 ? x.tex : x.under, x.of)), ...own.map((x) => R15 ? null : get(x.over, x.of))]);
    const A = R15 ? ATLAS15 : ATLAS6, k = t || rest.some(Boolean) ? 2 : 1, on = canvas(A.w, A.h, k), helper = (n: string) => kit.mesh(`${COMP}${n}.mesh`);
    const lies = (x: Part, area: Area, q: Pixels | null | undefined) => { const m = meshes.get(x.name); if (m && q) { kit.now(x.of); if (!over(on, area, m, q) && x.of) lost.add(x.of); } };
    if (R15) {
      const [torso, left, right] = await Promise.all([helper("R15CompositTorsoBase"), helper("R15CompositLeftArmBase"), helper("R15CompositRightArmBase")]);
      if (p) { lay(on, ATLAS15.torso, torso, p); lay(on, ATLAS15.leftLeg, left, p); lay(on, ATLAS15.rightLeg, right, p); }
      if (s) { lay(on, ATLAS15.torso, torso, s); lay(on, ATLAS15.leftArm, left, s); lay(on, ATLAS15.rightArm, right, s); }
      if (t) sheet(on, [2, 74, 128, 128], t);
      own.forEach((x, i) => lies(x, ATLAS15[area(x.name) as "torso"], rest[i]));
    } else {
      const full: Area = [0, 0, A.w, A.h], [sh, pa] = await Promise.all([helper("CompositShirtTemplate"), helper("CompositPantsTemplate")]);
      own.forEach((x, i) => lies(x, full, rest[i]));
      if (p) lay(on, full, pa, p); if (s) lay(on, full, sh, s); if (t) sheet(on, [32, 64, 128, 128], t, true);
      own.forEach((x, i) => lies(x, full, rest[own.length + i]));
    }
    return { key, w: on.w, h: on.h, data: new Uint8Array(on.data.buffer) };
  } };
}
