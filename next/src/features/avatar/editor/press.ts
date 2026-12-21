// A press on a card: finds out what it holds, and puts it on the draft of that moment. Nothing here changes the account.
import { getOutfit, type Look, type Rules, type WAsset } from "../api/avatar.shared";
import { findItems } from "../api/items.shared";
import { item } from "../../../core/lookups";
import { readOutfitLook, UnreadableError } from "../look/read";
import { isObj, needId, posInt } from "../look/types";
import { read, type Life } from "../net";
import type { Say, Stage } from "../staged/state";
import { putSet, readBackground, readLook, wearsAll, type SetKind } from "./sets";
import { lookUrl, OUTFIT, type Card } from "./sources";

export type Set3 = { name: string; look: Look; kind: SetKind; /** undefined: it says nothing about one. */ background?: number };
const BACKGROUND = 92, EMOTE = 61;
const OUTFIT_KIND: Record<number, SetKind> = { [OUTFIT.character]: "character", [OUTFIT.head]: "head", [OUTFIT.creation]: "outfit", [OUTFIT.shoes]: "shoes", [OUTFIT.animations]: "animations", [OUTFIT.makeup]: "makeup" }, BUNDLE_KIND: Record<number, SetKind> = { 1: "character", 2: "animations", 3: "shoes", 4: "head" };
const v4 = (path: string) => `https://avatar.roblox.com/v4/${path}`, ALL = [0, 1, 2, 3, 4, 5, 6].map((n) => `selectionTypes=${n}`).join("&");
/** v4 answers: the look sits in `avatarModel` or `outfitModel`, with other names for the same fields. */
function model(raw: unknown): { look: Look; background?: number } {
  const m = isObj(raw) ? raw["outfitModel"] ?? raw["avatarModel"] : null;
  if (!isObj(m)) throw new UnreadableError("outfit");
  const c = m["bodyColor3s"] ?? (isObj(m["bodyColors"]) && "headColor3" in m["bodyColors"] ? m["bodyColors"] : undefined), b = readBackground(raw);
  return { look: readOutfitLook({ playerAvatarType: m["playerAvatarType"], assets: m["assets"], bodyColor3s: c, scale: m["scale"] ?? m["scales"] }), ...(b === null ? {} : { background: b }) };
}
export const outfitNow = (life: Life, id: number, fresh = false): Promise<{ look: Look; background?: number; name: string }> => read(life, v4(`outfits/${needId(id, "outfit")}/details`), { private: true, maxAge: 60_000, fresh, retry: false,
  parse: (raw) => { const m = isObj(raw) ? raw["outfitModel"] : null, name = isObj(m) && typeof m["name"] === "string" ? m["name"] : isObj(raw) && typeof raw["name"] === "string" ? raw["name"] : ""; return { ...model(raw), name }; } });
export const avatarOf = (life: Life, uid: number): Promise<{ look: Look; background?: number }> => read(life, `${v4(`avatar/users/${needId(uid, "user")}`)}?${ALL}`, { maxAge: 60_000, retry: false, parse: model });
/** The backdrop of the viewer's own avatar. null: it can't be told, and then it is never written. */
export const backgroundNow = (life: Life): Promise<number | null> => read(life, `${v4("avatar")}?${ALL}`, { private: true, fresh: true, retry: false, parse: readBackground }).catch(() => null);

/** What a set holds. Rejects when it can't be read. */
export async function open(life: Life, c: Card, rules: Rules): Promise<Set3> {
  if (c.kind === "Avatar") return { ...await avatarOf(life, Number(c.id)), name: c.name, kind: "avatar" };
  if (c.kind === "Look") {
    const l = await read(life, lookUrl(String(c.id)), { maxAge: 60_000, retry: false, parse: readLook });
    const names = await Promise.all(l.parts.map((p) => p.name || item(life, `Asset:${p.id}`).then((r) => (typeof r?.["name"] === "string" ? r["name"] : `#${p.id}`), () => `#${p.id}`)));
    const assets = l.parts.map((p, i): WAsset => ({ id: p.id, name: names[i]!, assetType: { id: p.type, name: typeName(rules, p.type) }, ...(p.meta ? { meta: p.meta } : {}) }));
    return { look: { type: l.type, colors: l.colors, scales: l.scales, assets }, name: l.name, kind: "look" };
  }
  if (c.kind === "Outfit") {
    const kind = OUTFIT_KIND[c.type] ?? "plain", o = kind === "outfit" ? await outfitNow(life, Number(c.id)) : await getOutfit(life, Number(c.id));
    return { ...o, name: c.name || o.name, kind };
  }
  const kind = BUNDLE_KIND[c.type] ?? "plain", inside = await read(life, `https://catalog.roblox.com/v1/catalog/items/${needId(Number(c.id), "bundle")}/details?itemType=Bundle`, { maxAge: 600_000, retry: false,
    parse: (raw) => { const l = isObj(raw) ? raw["bundledItems"] : null; if (!Array.isArray(l) || !l.length) throw new UnreadableError("bundle"); return l.filter(isObj).flatMap((x) => (posInt(x["id"]) ? [{ id: posInt(x["id"])!, outfit: x["type"] === "UserOutfit" }] : [])); } });
  const o = inside.find((x) => x.outfit);
  if (o) return { ...await getOutfit(life, o.id), name: c.name, kind };
  const f = await findItems(life, inside.map((x) => x.id), rules);
  if (!f.items.length) throw new UnreadableError("bundle");
  return { look: { type: null, colors: null, scales: null, assets: f.items }, name: c.name, kind: kind === "character" ? "plain" : kind };
}
const typeName = (rules: Rules, type: number): string => rules.wearableAssetTypes?.find((t) => t.id === type)?.name ?? "Item";
const MOVE: Record<number, string> = { 48: "climb", 50: "fall", 51: "idle", 52: "jump", 53: "run", 54: "swim", 55: "walk" };

/** Is it on the draft? For a set: is all of it on. */
export const isOn = (s: Stage, c: Card): boolean => c.kind === "Asset" ? (c.type === BACKGROUND ? s.rest.background === c.id : s.draft.some((a) => a.id === c.id)) : !!c.items?.length && wearsAll({ assets: s.draft, rest: s.rest }, { assets: c.items.map((id) => ({ id, name: "", assetType: { id: 0, name: "" } })) });

export async function press(life: Life, s: Stage, c: Card, o: { say: Say; play(anim: string): void; playing(): string }): Promise<void> {
  const { say } = o;
  if (c.kind === "Asset") {
    const id = Number(c.id);
    if (c.type === EMOTE) { const name = `emote.${id}`; o.play(o.playing() === name ? "idle" : name); return; }
    if (c.type === BACKGROUND) {
      const off = s.rest.background === id;
      s.put(s.draft, { background: off ? 0 : id }); say(off ? "The background is off. Not saved yet." : `${c.name} is your background now. Not saved yet.`);
      return;
    }
    const kind = s.rules.wearableAssetTypes?.find((t) => t.id === c.type);
    const on = s.draft.some((a) => a.id === id);
    if (!on && (!kind || kind.maxNumber < 1)) { say(`${c.name} can't be worn with this editor.`, "bad"); return; }
    if (s.toggle({ id, name: c.name, assetType: { id: c.type, name: kind?.name ?? "Item" } })) o.play(on ? "idle" : MOVE[c.type] ?? "idle");
    return;
  }
  const set = await open(life, c, s.rules);
  if (life.signal.aborted) return;
  if (s.busy) { say("Your avatar is being saved. Press it again in a moment."); return; }
  const p = putSet({ assets: s.draft, rest: s.rest }, set.look, set.kind, s.rules, set.background);
  s.put(p.assets, p.rest); o.play("idle");
  if (p.left.length) say(`Not everything fits. ${p.left.join(" ")}`, "bad");
  else say(p.off ? `Took off ${set.name}. Not saved yet.` : `Put on ${set.name}. Not saved yet.`);
}
