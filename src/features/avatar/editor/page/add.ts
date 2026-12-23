// Turning ids into things to wear: a pasted link, a card of a list, a bundle, a published look.
import { id, item as itemRow, rows, text } from "../../../../core/lookups";
import { getOutfit, sinceSent } from "../../api/avatar.shared";
import { gone } from "../engine/pack";
import { readOutfit } from "../../look/read";
import type { Ref } from "../../look/refs";
import { isObj, type Look, type WAsset } from "../../look/types";
import { read, type Life } from "../../net";
import type { Editor } from "./app";
import type { Play } from "./engine";
import { lookUrl, OUTFIT_KIND, readLookRow, type Card } from "./lists";
import { readBackground } from "./now";
import { onto, type Doc } from "./state";
import { animationFor, EMOTE, isOn, keepOn, press, pressSet, setOn, wearAll, type SetKind } from "./wear";

const TYPE: Record<number, string> = { 2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm", 30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory",
  45: "FrontAccessory", 46: "BackAccessory", 47: "WaistAccessory", 48: "ClimbAnimation", 49: "DeathAnimation", 50: "FallAnimation", 51: "IdleAnimation", 52: "JumpAnimation", 53: "RunAnimation", 54: "SwimAnimation", 55: "WalkAnimation", 56: "PoseAnimation", 61: "EmoteAnimation",
  64: "TShirtAccessory", 65: "ShirtAccessory", 66: "PantsAccessory", 67: "JacketAccessory", 68: "SweaterAccessory", 69: "ShortsAccessory", 70: "LeftShoeAccessory", 71: "RightShoeAccessory", 72: "DressSkirtAccessory", 76: "EyebrowAccessory", 77: "EyelashAccessory", 78: "MoodAnimation",
  79: "DynamicHead", 88: "FaceMakeup", 89: "LipMakeup", 90: "EyeMakeup", 92: "AvatarBackground", 97: "SpawnEffect" };
export const toItem = (n: number, name: string, type: number): WAsset => ({ id: n, name, assetType: { id: type, name: TYPE[type] ?? "Item" } });

/** The items of a bundle, whole or not at all. */
async function bundleLook(life: Life, n: number): Promise<{ look: Look; kind: SetKind | null; name: string } | null> {
  const r = await itemRow(life, `Bundle:${n}`);
  if (!r) return null;
  const inside = Array.isArray(r["bundledItems"]) ? (r["bundledItems"] as unknown[]).filter(isObj) : [], body = inside.find((x) => x["type"] === "UserOutfit"), kind = ({ 1: "character", 2: "moves" } as const)[r["bundleType"] as 1] ?? null, name = text(r["name"]) ?? `Bundle ${n}`;
  const outfit = body && id(body["id"]);
  if (outfit) { const o = await getOutfit(life, outfit); return { look: o.look, kind, name }; }
  const ids = inside.filter((x) => x["type"] === "Asset").map((x) => id(x["id"]));
  if (!ids.length || ids.includes(null)) return null;
  const rowsOf = await Promise.all((ids as number[]).map((x) => itemRow(life, `Asset:${x}`)));
  const list = rowsOf.map((x, i) => { const t = x && id(x["assetType"]); return t ? toItem((ids as number[])[i]!, text(x["name"]) ?? `#${ids[i]}`, t) : null; });
  return list.includes(null) ? null : { look: { type: null, colors: null, scales: null, assets: list as WAsset[] }, kind, name };
}
/** An outfit with its background. The newer address knows the background, the older one is what the area reads everywhere. */
export async function outfitDoc(life: Life, n: number, fresh = false): Promise<{ name: string; look: Look; bg: WAsset | null | undefined }> {
  const [o, bg] = await Promise.all([getOutfit(life, n, fresh), read(life, `https://avatar.roblox.com/v4/outfits/${n}/details`, { parse: readBackground, maxAge: sinceSent(600_000), fresh, hidden: fresh, retry: false }).catch(() => undefined)]);
  return { name: o.name, look: o.look, bg };
}
export async function lookDoc(life: Life, look: string | number): Promise<Look> {
  const raw = await read(life, lookUrl(look), { parse: (x) => x, maxAge: 60_000 }), l = (isObj(raw) && isObj(raw["look"]) ? raw["look"] : raw) as Record<string, unknown>, p = isObj(l["avatarProperties"]) ? l["avatarProperties"] : {}, ids = readLookRow(raw).all;
  const found = await Promise.all(ids.map((x) => itemRow(life, `Asset:${x}`)));
  const assets = found.map((r, i) => { const t = r && id(r["assetType"]); return t ? { ...toItem(ids[i]!, text(r["name"]) ?? `#${ids[i]}`, t), ...metaOf(l, ids[i]!) } : null; }).filter((a): a is WAsset => !!a);
  if (assets.length < ids.length / 2) throw new Error("Most items of this look are gone.");
  return readOutfit({ name: text(l["name"]) ?? "Look", playerAvatarType: p["playerAvatarType"] ?? "R15", assets, bodyColor3s: p["bodyColor3s"], scale: p["scale"] }, 0).look;
}
/** Where the maker of a look put an item. */
function metaOf(l: Record<string, unknown>, n: number): { meta?: Record<string, unknown> } {
  for (const i of rows(l, "items")) for (const x of [i, ...(Array.isArray(i["assetsInBundle"]) ? i["assetsInBundle"] as unknown[] : [])]) if (isObj(x) && x["id"] === n && isObj(x["meta"])) return { meta: x["meta"] };
  return {};
}

/** "own": a whole avatar, it takes the place of everything that is on. */
export type Put = { look: Look; kind: SetKind | "own" | null; bg?: WAsset | null | undefined };
/** What is in a card, without putting it on. */
export async function setOf(life: Life, c: Pick<Card, "kind" | "id" | "type">): Promise<Put> {
  if (c.kind === "Look") return { look: await lookDoc(life, c.id), kind: "own" };
  if (c.kind === "Outfit") return { ...await outfitDoc(life, Number(c.id)), kind: OUTFIT_KIND[c.type] ?? "own" };
  const b = await bundleLook(life, Number(c.id));
  if (!b) throw new Error("This bundle couldn't be read.");
  return b;
}

/** A press on a card. Rejects when it could not be read; then nothing changed. */
export async function wearCard(e: Editor, c: Card): Promise<void> {
  if (c.kind === "Asset") {
    const n = Number(c.id), type = e.store.look.type;
    if (c.type === EMOTE) return e.stage.act({ emote: n }, type);
    const next = press(e.store.doc, toItem(n, c.name, c.type));
    if (next) { e.store.set(next); if (c.type >= 48 && c.type <= 56) e.stage.act({ move: animationFor(c.type) }, type); }
    return;
  }
  return wearLater(e, c.kind === "Look" || c.kind === "Outfit" && (OUTFIT_KIND[c.type] ?? "own") === "own", async () => {
    const s = await setOf(e.ctx, c);
    if (c.kind !== "Look" || !s.look.assets.every((a) => a.assetType.id === EMOTE)) return s;
    e.say("There is nothing to wear in this look."); return null;
  });
}
let late: { was: Doc }[] = []; // sets that were pressed and are not here yet, oldest first. `was`: what was on then
/** A press on a set that has to be read first. The avatar ends as if every answer had been there at once: what was pressed later stays on top, and after a whole
 *  avatar (`whole`) an older set comes too late. */
export async function wearLater(e: Editor, whole: boolean, get: () => Promise<Put | null>): Promise<void> {
  const me = { was: e.store.doc };
  late = whole ? [me] : [...late, me];
  try {
    const s = await get(), at = late.indexOf(me);
    if (!s || at < 0) return;
    for (const l of late.slice(at + 1)) l.was = dressed(s, me.was, l.was);
    put(e, s, me.was);
  } catch (x) { if (late.includes(me)) throw x; } finally { late = late.filter((l) => l !== me); }
}
/** Puts on what is here already. */
export function wearSet(e: Editor, s: Put): void { if (s.kind === "own") late = []; put(e, s, e.store.doc); }
/** The set on top of `was`. What the user changed from there to `now` goes on top, and what was put on takes its place from the set. */
function dressed({ look, kind, bg }: Put, was: Doc, now: Doc): Doc {
  const next = kind === "own" ? wearAll(was, look, bg) : pressSet(was, look, kind), mine = now.look.assets.filter((a) => !isOn(was, a.id)), all = now === was ? next : onto(was, now, next);
  return mine.length ? { ...all, look: keepOn(all.look, mine) } : all;
}
function put(e: Editor, s: Put, was: Doc): void {
  const d = dressed(s, was, e.store.doc), none = gone.get(s.look.assets);
  if (none) gone.set(d.look.assets, none); // the 3D view names them
  e.store.set(d);
  if (s.kind === "own" && "bg" in s && s.bg === undefined) e.say("Its background couldn't be loaded, so yours stays as it is.");
  if (s.kind === "moves") e.stage.act({ move: "walk" }, e.store.look.type);
}

export async function addRefs(e: Editor, refs: readonly Ref[]): Promise<{ failed: string[] }> {
  const failed: string[] = [], puts: ((d: Doc) => Doc)[] = []; // put on together at the end: the user may change things while we look them up
  let play: Play = null;
  for (const r of refs) {
    if (r.kind === "bundle") { const b = await bundleLook(e.ctx, r.id); if (b) puts.push((d) => setOn(d, b.look) ? d : pressSet(d, b.look, b.kind)); else failed.push(`${r.id} is not a bundle Roblox knows.`); continue; }
    const row = await itemRow(e.ctx, `Asset:${r.id}`), t = row ? id(row["assetType"]) : null;
    if (!row || !t) { failed.push(`${r.id} is not an item Roblox knows.`); continue; }
    if (t === EMOTE) { play = { emote: r.id }; continue; }
    if (!TYPE[t]) { failed.push(`${text(row["name"]) ?? r.id} can't be worn.`); continue; }
    const item = toItem(r.id, text(row["name"]) ?? `#${r.id}`, t);
    puts.push((d) => d.look.assets.some((a) => a.id === r.id) || d.bg?.id === r.id ? d : press(d, item) ?? d); // adding never takes off
  }
  const d = puts.reduce((x, put) => put(x), e.store.doc);
  if (d !== e.store.doc) e.store.set(d);
  if (play) e.stage.act(play, d.look.type);
  return { failed };
}
