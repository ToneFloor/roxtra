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
import { EMOTE, isOn, onto, type Doc } from "./state";
import { animationFor, keepOn, press, pressSet, setOn, wearAll, type SetKind } from "./wear";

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
  const none: number[] = [], assets = found.flatMap((r, i): WAsset[] => { const t = r && id(r["assetType"]), n = ids[i]!; if (t) return [{ ...toItem(n, text(r["name"]) ?? `#${n}`, t), ...metaOf(l, n) }]; none.push(n); return []; });
  if (assets.length < ids.length / 2) throw new Error("Most items of this look are gone.");
  const { look: set } = readOutfit({ name: text(l["name"]) ?? "Look", playerAvatarType: p["playerAvatarType"] ?? "R15", assets, bodyColor3s: p["bodyColor3s"], scale: p["scale"] }, 0);
  if (none.length) gone.set(set.assets, none);
  return set;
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
export async function wearCard(e: Editor, c: Card): Promise<unknown> {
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
    e.say("There is nothing to wear in this look"); return null;
  });
}
/** What a press does to an avatar, when it is not a set. */
type Change = (d: Doc) => Doc;
let late: { /** what was on at the press */ was: Doc; end(): void }[] = []; // what was pressed and is not here yet, oldest first
/** A newer choice was made: a whole avatar, Undo, Redo or Discard. What is still on its way comes too late, and its card can be pressed again at once. */
const newer = (): void => { for (const l of late) l.end(); late = []; };
/** A press on something that has to be read first. The avatar ends as if every answer had been there at once: what was pressed later stays on top, and after a
 *  newer choice (`whole`: this is one) it doesn't come any more. True: it came on. */
export async function wearLater(e: Editor, whole: boolean, get: () => Promise<Put | Change | null>): Promise<boolean> {
  if (whole) newer();
  const me = { was: e.store.doc, end() {} }, over = new Promise<null>((ok) => { me.end = () => ok(null); }), off = e.store.on((_, why) => { if (why === "undo") newer(); });
  late.push(me);
  try {
    const s = await Promise.race([get(), over]), at = late.indexOf(me);
    if (!s || at < 0) return false;
    for (const l of late.slice(at + 1)) l.was = dressed(s, me.was, l.was);
    put(e, s, me.was); return true;
  } finally { off(); late = late.filter((l) => l !== me); }
}
/** Puts on what is here already. */
export function wearSet(e: Editor, s: Put): void { if (s.kind === "own") newer(); put(e, s, e.store.doc); }
/** The change on top of `was`. What the user changed from there to `now` goes on top, and what was put on takes its place from the set. */
function dressed(s: Put | Change, was: Doc, now: Doc): Doc {
  const next = typeof s === "function" ? s(was) : s.kind === "own" ? wearAll(was, s.look, s.bg) : pressSet(was, s.look, s.kind), mine = now.look.assets.filter((a) => !isOn(was, a.id)), all = now === was ? next : onto(was, now, next);
  return mine.length ? { ...all, look: keepOn(all.look, mine) } : all;
}
function put(e: Editor, s: Put | Change, was: Doc): void {
  const d = dressed(s, was, e.store.doc);
  if (typeof s === "function") return e.store.set(d);
  const none = gone.get(s.look.assets);
  if (none) gone.set(d.look.assets, none); // the 3D view names them
  e.store.set(d);
  if (s.kind === "own" && "bg" in s && s.bg === undefined) e.say("Its background couldn't be loaded, so yours stays as it is");
  if (s.kind === "moves") e.stage.act({ move: "walk" }, e.store.look.type);
}

/** `on`: how many are on now. An emote only plays; and nothing comes on when the user chose something newer meanwhile. */
export async function addRefs(e: Editor, refs: readonly Ref[]): Promise<{ on: number; failed: string[] }> {
  const failed: string[] = [], puts: Change[] = [], play: Play[] = [];
  const on = await wearLater(e, false, async () => {
    const found = await Promise.all(refs.map((r) => r.kind === "bundle" ? bundleLook(e.ctx, r.id).then((b) => ({ r, b, row: null })) : itemRow(e.ctx, `Asset:${r.id}`).then((row) => ({ r, b: null, row }))));
    for (const { r, b, row } of found) {
      if (r.kind === "bundle") { if (b) puts.push((d) => setOn(d, b.look) ? d : pressSet(d, b.look, b.kind)); else failed.push(`${r.id} is not a bundle Roblox knows.`); continue; }
      const t = row ? id(row["assetType"]) : null;
      if (!row || !t) { failed.push(`${r.id} is not an item Roblox knows.`); continue; }
      if (t === EMOTE) { play.push({ emote: r.id }); continue; }
      if (!TYPE[t]) { failed.push(`${text(row["name"]) ?? r.id} can't be worn.`); continue; }
      const item = toItem(r.id, text(row["name"]) ?? `#${r.id}`, t);
      puts.push((d) => isOn(d, r.id) ? d : press(d, item) ?? d); // adding never takes off
    }
    return (d) => puts.reduce((x, put) => put(x), d);
  });
  if (on && play.length) e.stage.act(play.at(-1)!, e.store.look.type);
  return { on: on ? puts.length : 0, failed };
}
