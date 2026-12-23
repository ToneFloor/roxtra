// A look becomes a figure: body, colours, clothes and everything worn, as plain data for the page. Runs in the worker.
import { COLOR_KEYS, type Look, type WAsset } from "../../look/types";
import { makeBody, type Body, type Part, type Ref } from "./body";
import { bake, box, brief, grow, NOBOX } from "./bake";
import type { AllFiles } from "./files";
import { rgb, stuff, wear, type Stuff, type Worn } from "./gear";
import type { Bone, Box, Figure, Geo, Hang, Img, Piece, Surface } from "./kinds";
import { ID, inv, mul, point, type V3 } from "./math";
import type { Mesh } from "./mesh";
import { ATLAS15, ATLAS6, canvas, difference, lay, over, sheet, type Area } from "./paint";
import { extraBones, faceOf } from "./face";
import { movesOf } from "./moves";
import { area } from "./rig";
import { fileOf, list, str, within, type Inst } from "./rbxm";
import { shape } from "./shape";
import { dress } from "./wrap";

export type Kit = AllFiles & { /** a picture the graphics card can take; `raw`: colours not multiplied by alpha */ picture(ref: Ref, raw: boolean): Promise<Omit<Img, "key">> };
const WORN = new Set([8, 19, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]), AREAS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"] as const, COMP = "avatar/compositing/";
/** What Roblox puts on a body without clothes whose torso and legs have about the same colour. */
const PLAIN = { shirt: 855759986, pants: 867818313, near: 11.4 };
const ACCESSORY = "avatar_meshpart_accessory", copy = (g: Geo): Geo => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === "string" ? v : v.slice()])) as Geo;
const wrapped = (roots: Inst[]) => [...within(roots)].some((i) => i.cls === "WrapLayer");

export async function makeFigure(look: Look, kit: Kit, have: Set<string>, exact: boolean): Promise<Figure> {
  const lost = new Set<number>(), body = await makeBody(look, { model: (id, f) => kit.model(id, f), lost: (id) => { lost.add(id); } });
  const geos = new Map<string, Geo>(), images = new Map<string, Promise<Img | null>>(), pieces: Piece[] = [], hangs = new Map<number, Hang>(), names = new Map<string, number>(), bones: Bone[] = [];
  for (const [name, up, c0, c1] of [["HumanoidRootPart", "", ID, ID] as const, ...body.joints.map((j) => [j.child, j.up, j.c0, j.c1] as const)]) { names.set(name, bones.length); bones.push({ name, up: names.get(up) ?? -1, c0, c1, at: body.parts.get(name)!.cf }); }
  const tones = COLOR_KEYS.map((k) => rgb(look.colors?.[k] ?? "A3A2A5")), all: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, head: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] };
  /** A picture by its key. One that can't be had is left away, and its item is named. */
  const image = (ref: Ref | null, id: number, raw = false): string | null => {
    if (ref === null) return null;
    const key = `${ref}${raw ? " raw" : ""}`; if (!have.has(key) && !images.has(key)) images.set(key, kit.picture(ref, raw).then((p) => ({ key, ...p }), () => { if (id) lost.add(id); return null; }));
    return key;
  };
  const surface = (s: Stuff, id: number, tone: V3 | "body" = s.tone): Surface => ({ ...s, tone, map: image(s.map, id, s.mode === "opaque"), normal: image(s.normal, id, true), rough: image(s.rough, id, true), metal: image(s.metal, id, true), glow: s.glow && { ...s.glow, mask: image(s.glow.mask, id, true) } });

  // ── the body: every part without a surface of its own is one mesh with one painted picture ──
  const meshOf = async (p: Part): Promise<Mesh | null> => { if (p.mesh === null) return null; try { return await kit.mesh(p.mesh); } catch { if (p.of) lost.add(p.of); return null; } };
  const parts = [...body.parts.values()].filter((p) => p.name !== "HumanoidRootPart"), meshes = new Map(await Promise.all(parts.map(async (p) => [p.name, await meshOf(p)] as const)));
  for (const p of parts) { const m = meshes.get(p.name); if (m?.bones.length) extraBones(p, m, names, bones); }
  const headMesh = meshes.get("Head"), face = headMesh ? faceOf(body.parts.get("Head")!, headMesh, names) : null, moves = movesOf(look, (id) => kit.model(id), (id) => { lost.add(id); });
  void moves.then((m) => { for (const n of ["idle", "mood"]) if (m[n]?.[0]) void kit.model(m[n][0][0]).catch(() => {}); }); // the page asks for these first
  const shapeKey = parts.map((p) => `${p.mesh}*${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}`).join("|"), skinny = parts.filter((p) => meshes.get(p.name) && p.name !== "Head" && !p.skin), A = body.type === "R15" ? ATLAS15 : ATLAS6;
  const uvOf = (p: Part): [number, number, number, number] => { if (body.type === "R6") return [0, 0, 1, 1]; const [x, y, w, h] = ATLAS15[area(p.name) as "torso"] as Area; return [x / A.w, y / A.h, w / A.w, h / A.h]; };
  const add = (g: Geo, b: Box, onHead: boolean) => { if (!have.has(g.key)) geos.set(g.key, g); grow(all, b); if (onHead) grow(head, b); };

  // ── soft clothes, and the skin nobody sees under them ──
  const worn = (await Promise.all(look.assets.filter((a) => WORN.has(a.assetType.id)).map(async (a) => { try { const roots = await kit.model(a.id, a.assetType.id === 19 ? "" : ACCESSORY); return [{ a, roots, soft: wrapped(roots) }]; } catch { lost.add(a.id); return []; } }))).flat();
  const { pieces: cloth, skin } = await dress(worn.filter((w) => w.soft).map((w) => w.a), body, kit, names, (id) => { lost.add(id); }, exact);
  for (const c of cloth) { add(have.has(c.geo.key) ? c.geo : copy(c.geo), box(c.geo.pos), c.onHead); pieces.push({ id: c.id, geo: c.geo.key, bone: -1, place: ID, onHead: c.onHead, skin: surface(stuff(c.part), c.id) }); }
  const seen = (p: Part): Mesh => skin.get(p.name) ?? meshes.get(p.name)!, under = skin.size ? ` under ${brief(cloth.map((c) => c.geo.key).join())}` : "";

  if (skinny.length) {
    const g = bake(`body ${shapeKey}${under}`, skinny.map((p) => ({ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: uvOf(p), area: AREAS.indexOf(area(p.name)) })), names);
    add(g, box(g.pos), false);
    const paint = await clothes(look, body, meshes, skinny, kit, lost);
    if (paint && !have.has(paint.key)) images.set(paint.key, paint.make());
    pieces.push({ id: 0, geo: g.key, bone: -1, place: ID, skin: { map: paint?.key ?? null, mode: "over", tone: "body", by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false } });
  }
  for (const p of parts) if (meshes.get(p.name) && (p.name === "Head" || p.skin)) {
    const g = bake(`${p.mesh} ${p.fit.map((v) => v.toFixed(4))}@${p.cf.map((v) => v.toFixed(4))}${under}`, [{ mesh: seen(p), to: mul(p.cf, p.fit), bone: names.get(p.name)!, uv: [0, 0, 1, 1], area: 0 }], names);
    add(g, box(g.pos), p.name === "Head");
    const own = p.from?.cls === "MeshPart" ? stuff(p.from) : null, tone = tones[AREAS.indexOf(area(p.name))]!, bare: Surface = { map: image(p.tex ?? p.face, p.of), mode: "over", tone, by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false };
    pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, onHead: p.name === "Head", skin: own ? { ...surface(own, p.of), tone } : bare });
    if (p.tex !== null && p.face !== null) pieces.push({ id: p.of, geo: g.key, bone: -1, place: ID, skin: { ...bare, map: image(p.face, 0), mode: "holes" } });
  }

  // ── hard things ──
  await Promise.all(worn.filter((w) => !w.soft).map(async ({ a, roots }) => {
    let w: Worn | null; try { w = wear(a, roots, body); } catch { w = null; }
    if (!w) { lost.add(a.id); return; }
    const root = inv(list(w.root, "CFrame", ID)), bone = names.get(w.bone)!, at = body.parts.get(w.bone)!.cf; let hang: Hang | null = null;
    for (const s of w.solids) {
      const key = typeof s.mesh === "object" ? s.mesh.shape : `m ${s.mesh}`; let m: Mesh; try { m = typeof s.mesh === "object" ? shape(s.mesh.shape) : await kit.mesh(s.mesh); } catch { lost.add(a.id); continue; }
      const place = mul(mul(w.place, mul(root, list(s.part, "CFrame", ID))), s.fit), b = box(m.pos, mul(at, place));
      add({ key, pos: m.pos, nor: m.nor, uv: m.uv, idx: m.idx, ...(m.col ? { col: m.col } : {}), ...(m.tan ? { tan: Float32Array.from(m.tan, (v) => v / 127) } : {}) }, b, w.bone === "Head");
      if (!hang || s.part === w.root) hang = { bone, at: [...point(inv(at), (b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2), ...w.at.slice(3)], long: Math.max(1, b.hi.reduce((n, v, i) => n + v - b.lo[i]!, 0) / 3) };
      pieces.push({ id: a.id, geo: key, bone, place, skin: surface(s.stuff, a.id) });
    }
    if (hang) hangs.set(a.id, hang);
  }));

  const drawn = (await Promise.all(images.values())).filter((i) => i !== null), low = body.hip;
  for (const b of [all, head]) { b.lo[1] += low; b.hi[1] += low; }
  return { type: body.type, bones, geos: [...geos.values()], images: drawn, pieces, hangs: [...hangs], tones, hip: body.hip, moves: await moves, face, calm: look.assets.some((a) => a.assetType.id === 79 && a.meta?.["staticFacialAnimation"] === true), armed: look.assets.some((a) => a.assetType.id === 19 && hangs.has(a.id)), box: all, head, lost: look.assets.flatMap((a) => lost.has(a.id) ? a.id : []) };
}

/** What is painted on the body: nothing, or a key and how to make the picture. */
async function clothes(look: Look, body: Body, meshes: Map<string, Mesh | null>, parts: Part[], kit: Kit, lost: Set<number>): Promise<{ key: string; make(): Promise<Img | null> } | null> {
  const worn = (t: number) => look.assets.filter((a) => a.assetType.id === t).at(-1), c = look.colors && COLOR_KEYS.map((k) => rgb(look.colors![k]));
  const template = async (a: WAsset | undefined, cls: string, prop: string): Promise<{ ref: Ref; id: number } | null> => {
    if (!a) return null; try { const i = [...within(await kit.model(a.id))].find((x) => x.cls === cls), ref = i ? fileOf(str(i, prop)) : null; if (ref !== null) return { ref, id: a.id }; } catch { /* named below */ }
    lost.add(a.id); return null;
  };
  let [pants, shirt, tee] = await Promise.all([template(worn(12), "Pants", "PantsTemplate"), template(worn(11), "Shirt", "ShirtTemplate"), template(worn(2), "ShirtGraphic", "Graphic")]);
  if (!worn(11) && !worn(12) && c && (difference(c[1]!, c[4]!) < PLAIN.near || difference(c[1]!, c[5]!) < PLAIN.near)) { shirt = { ref: PLAIN.shirt, id: 0 }; pants = { ref: PLAIN.pants, id: 0 }; }
  const own = parts.filter((p) => p.tex !== null && p.of || p.under || p.over); if (!pants && !shirt && !tee && !own.length) return null;
  const R15 = body.type === "R15", key = `paint ${body.type} ${pants?.ref} ${shirt?.ref} ${tee?.ref} ${own.map((p) => `${p.name}:${R15 ? p.mesh : ""}:${p.tex}:${p.under}:${p.over}`)}`;
  return { key, make: async () => {
    const get = async (ref: Ref | null | undefined, id: number) => { if (ref === null || ref === undefined) return null; try { return await kit.pixels(ref); } catch { if (id) lost.add(id); return null; } };
    const [p, s, t, ...rest] = await Promise.all([get(pants?.ref, pants?.id ?? 0), get(shirt?.ref, shirt?.id ?? 0), get(tee?.ref, tee?.id ?? 0), ...own.map((x) => get(R15 ? x.tex : x.under, x.of)), ...own.map((x) => R15 ? null : get(x.over, x.of))]);
    const A = R15 ? ATLAS15 : ATLAS6, k = t || rest.some(Boolean) ? 2 : 1, on = canvas(A.w, A.h, k), helper = (n: string) => kit.mesh(`${COMP}${n}.mesh`);
    if (R15) {
      const [torso, left, right] = await Promise.all([helper("R15CompositTorsoBase"), helper("R15CompositLeftArmBase"), helper("R15CompositRightArmBase")]);
      if (p) { lay(on, ATLAS15.torso, torso, p); lay(on, ATLAS15.leftLeg, left, p); lay(on, ATLAS15.rightLeg, right, p); }
      if (s) { lay(on, ATLAS15.torso, torso, s); lay(on, ATLAS15.leftArm, left, s); lay(on, ATLAS15.rightArm, right, s); }
      if (t) sheet(on, [2, 74, 128, 128], t);
      own.forEach((x, i) => { const m = meshes.get(x.name), q = rest[i]; if (m && q) over(on, ATLAS15[area(x.name) as "torso"], m, q); });
    } else {
      const full: Area = [0, 0, A.w, A.h], [sh, pa] = await Promise.all([helper("CompositShirtTemplate"), helper("CompositPantsTemplate")]);
      own.forEach((x, i) => { const m = meshes.get(x.name), q = rest[i]; if (m && q) over(on, full, m, q); });
      if (p) lay(on, full, pa, p); if (s) lay(on, full, sh, s); if (t) sheet(on, [32, 64, 128, 128], t, true);
      own.forEach((x, i) => { const m = meshes.get(x.name), q = rest[own.length + i]; if (m && q) over(on, full, m, q); });
    }
    return { key, w: on.w, h: on.h, data: new Uint8Array(on.data.buffer) };
  } };
}
